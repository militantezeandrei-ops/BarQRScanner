package expo.modules.scanbeeper

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.SoundPool
import android.media.ToneGenerator
import android.os.Build
import androidx.exifinterface.media.ExifInterface
import androidx.heifwriter.HeifWriter
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.util.concurrent.ConcurrentHashMap
import kotlin.math.PI
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlin.math.tanh

class ScanBeeperModule : Module() {
  private val lock = Any()
  private var initialized = false

  private var mediaPool: SoundPool? = null
  private var notifPool: SoundPool? = null

  private var mediaSuccessId = 0
  private var mediaDuplicateId = 0
  private var notifSuccessId = 0
  private var notifDuplicateId = 0

  private val loadedMediaIds = ConcurrentHashMap.newKeySet<Int>()
  private val loadedNotifIds = ConcurrentHashMap.newKeySet<Int>()

  private var mediaToneGen: ToneGenerator? = null
  private var notifToneGen: ToneGenerator? = null
  private var ringToneGen: ToneGenerator? = null

  override fun definition() = ModuleDefinition {
    Name("ScanBeeper")

    OnCreate {
      try {
        ensureInitialized()
      } catch (_: Throwable) {
        // Defer initialization until first play call if context is not ready yet
      }
    }

    OnDestroy {
      releaseAll()
    }

    Function("preload") {
      ensureInitialized()
      getStatusMap()
    }

    Function("playSuccess") {
      playTone(true)
    }

    Function("playDuplicate") {
      playTone(false)
    }

    Function("getAudioStatus") {
      getStatusMap()
    }

    AsyncFunction("processSquareHeic") { sourcePath: String, outputDir: String, baseName: String, maxSize: Int, quality: Int ->
      processSquareHeic(sourcePath, outputDir, baseName, maxSize, quality)
    }
  }

  private fun getAppContext(): Context? = appContext.reactContext

  private fun ensureInitialized() {
    val context = getAppContext() ?: return
    synchronized(lock) {
      if (initialized && mediaPool != null && notifPool != null) {
        return
      }

      val successFile = ensureWavFile(context, SUCCESS_WAV_NAME, buildSuccessWav())
      val duplicateFile = ensureWavFile(context, DUPLICATE_WAV_NAME, buildDuplicateWav())

      if (mediaPool == null) {
        val mediaAttrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        val pool = SoundPool.Builder()
          .setMaxStreams(4)
          .setAudioAttributes(mediaAttrs)
          .build()
        pool.setOnLoadCompleteListener { _, sampleId, status ->
          if (status == 0) {
            loadedMediaIds.add(sampleId)
          }
        }
        mediaSuccessId = pool.load(successFile.absolutePath, 1)
        mediaDuplicateId = pool.load(duplicateFile.absolutePath, 1)
        mediaPool = pool
      }

      if (notifPool == null) {
        val notifAttrs = AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build()
        val pool = SoundPool.Builder()
          .setMaxStreams(4)
          .setAudioAttributes(notifAttrs)
          .build()
        pool.setOnLoadCompleteListener { _, sampleId, status ->
          if (status == 0) {
            loadedNotifIds.add(sampleId)
          }
        }
        notifSuccessId = pool.load(successFile.absolutePath, 1)
        notifDuplicateId = pool.load(duplicateFile.absolutePath, 1)
        notifPool = pool
      }

      initialized = true
    }
  }

  private fun playTone(isSuccess: Boolean): Map<String, Any> {
    val context = getAppContext()
      ?: return mapOf(
        "played" to false,
        "muted" to false,
        "engine" to "none",
        "mediaVolume" to 0,
        "mediaMaxVolume" to 0,
        "notifVolume" to 0,
        "notifMaxVolume" to 0,
        "ringerMode" to AudioManager.RINGER_MODE_NORMAL
      )

    try {
      ensureInitialized()
    } catch (_: Throwable) {
      // ToneGenerator fallback below still works even if cache WAV setup failed
    }

    val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    val mediaVol = audioManager?.getStreamVolume(AudioManager.STREAM_MUSIC) ?: 1
    val mediaMax = audioManager?.getStreamMaxVolume(AudioManager.STREAM_MUSIC) ?: 15
    val notifVol = audioManager?.getStreamVolume(AudioManager.STREAM_NOTIFICATION) ?: 0
    val notifMax = audioManager?.getStreamMaxVolume(AudioManager.STREAM_NOTIFICATION) ?: 7
    val ringVol = audioManager?.getStreamVolume(AudioManager.STREAM_RING) ?: 0
    val ringerMode = audioManager?.ringerMode ?: AudioManager.RINGER_MODE_NORMAL

    var played = false
    var muted = false
    var engine = "none"

    if (mediaVol > 0) {
      if (tryPlayPool(mediaPool, loadedMediaIds, if (isSuccess) mediaSuccessId else mediaDuplicateId)) {
        played = true
        engine = "soundpool_media"
      } else if (tryPlayToneGen(AudioManager.STREAM_MUSIC, isSuccess)) {
        played = true
        engine = "tonegen_media"
      }
    } else if (notifVol > 0) {
      if (tryPlayPool(notifPool, loadedNotifIds, if (isSuccess) notifSuccessId else notifDuplicateId)) {
        played = true
        engine = "soundpool_notification"
      } else if (tryPlayToneGen(AudioManager.STREAM_NOTIFICATION, isSuccess)) {
        played = true
        engine = "tonegen_notification"
      }
    } else if (ringVol > 0) {
      if (tryPlayPool(notifPool, loadedNotifIds, if (isSuccess) notifSuccessId else notifDuplicateId)) {
        played = true
        engine = "soundpool_ring"
      } else if (tryPlayToneGen(AudioManager.STREAM_RING, isSuccess)) {
        played = true
        engine = "tonegen_ring"
      }
    } else {
      muted = true
      // Still submit to media pool in case device routes audio through an alternate output
      if (tryPlayPool(mediaPool, loadedMediaIds, if (isSuccess) mediaSuccessId else mediaDuplicateId)) {
        played = true
        engine = "soundpool_media_muted"
      } else {
        engine = "muted"
      }
    }

    return mapOf(
      "played" to played,
      "muted" to muted,
      "engine" to engine,
      "mediaVolume" to mediaVol,
      "mediaMaxVolume" to mediaMax,
      "notifVolume" to notifVol,
      "notifMaxVolume" to notifMax,
      "ringerMode" to ringerMode
    )
  }

  private fun tryPlayPool(
    pool: SoundPool?,
    loadedSet: Set<Int>,
    sampleId: Int
  ): Boolean {
    if (pool == null || sampleId <= 0 || !loadedSet.contains(sampleId)) {
      return false
    }
    return try {
      val streamId = pool.play(sampleId, 1.0f, 1.0f, 1, 0, 1.0f)
      streamId != 0
    } catch (_: Throwable) {
      false
    }
  }

  private fun tryPlayToneGen(streamType: Int, isSuccess: Boolean): Boolean {
    return try {
      val gen = synchronized(lock) {
        when (streamType) {
          AudioManager.STREAM_MUSIC -> {
            if (mediaToneGen == null) {
              mediaToneGen = ToneGenerator(AudioManager.STREAM_MUSIC, 100)
            }
            mediaToneGen
          }
          AudioManager.STREAM_NOTIFICATION -> {
            if (notifToneGen == null) {
              notifToneGen = ToneGenerator(AudioManager.STREAM_NOTIFICATION, 100)
            }
            notifToneGen
          }
          else -> {
            if (ringToneGen == null) {
              ringToneGen = ToneGenerator(AudioManager.STREAM_RING, 100)
            }
            ringToneGen
          }
        }
      } ?: return false

      if (isSuccess) {
        gen.startTone(ToneGenerator.TONE_PROP_ACK, 120)
      } else {
        gen.startTone(ToneGenerator.TONE_PROP_NACK, 200)
      }
    } catch (_: Throwable) {
      false
    }
  }

  private fun getStatusMap(): Map<String, Any> {
    val context = getAppContext()
    val audioManager = context?.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
    val mediaVol = audioManager?.getStreamVolume(AudioManager.STREAM_MUSIC) ?: 0
    val mediaMax = audioManager?.getStreamMaxVolume(AudioManager.STREAM_MUSIC) ?: 15
    val notifVol = audioManager?.getStreamVolume(AudioManager.STREAM_NOTIFICATION) ?: 0
    val notifMax = audioManager?.getStreamMaxVolume(AudioManager.STREAM_NOTIFICATION) ?: 7
    val ringerMode = audioManager?.ringerMode ?: AudioManager.RINGER_MODE_NORMAL
    val loaded =
      (mediaSuccessId > 0 && loadedMediaIds.contains(mediaSuccessId)) ||
      (notifSuccessId > 0 && loadedNotifIds.contains(notifSuccessId))

    return mapOf(
      "mediaVolume" to mediaVol,
      "mediaMaxVolume" to mediaMax,
      "notifVolume" to notifVol,
      "notifMaxVolume" to notifMax,
      "ringerMode" to ringerMode,
      "loaded" to loaded
    )
  }

  private fun ensureWavFile(context: Context, name: String, bytes: ByteArray): File {
    val file = File(context.cacheDir, name)
    if (!file.exists() || file.length().toInt() != bytes.size) {
      FileOutputStream(file).use { out ->
        out.write(bytes)
        out.flush()
      }
    }
    return file
  }

  private fun buildSuccessWav(): ByteArray {
    // Crisp 120ms high barcode-scanner beep at 44100Hz
    val numSamples = (SAMPLE_RATE * 0.120).roundToInt()
    val fadeIn = (SAMPLE_RATE * 0.003).roundToInt()
    val fadeOut = (SAMPLE_RATE * 0.015).roundToInt()
    val samples = ShortArray(numSamples)

    for (i in 0 until numSamples) {
      val t = i.toDouble() / SAMPLE_RATE.toDouble()
      val wave = (sin(2.0 * PI * 2400.0 * t) + 0.30 * sin(2.0 * PI * 4800.0 * t)) / 1.30
      val env = when {
        i < fadeIn -> i.toDouble() / fadeIn.toDouble()
        i > numSamples - fadeOut -> (numSamples - i).toDouble() / fadeOut.toDouble()
        else -> 1.0
      }
      val scaled = (wave * env * 0.95 * Short.MAX_VALUE).roundToInt()
      samples[i] = scaled.coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
    }

    return encodePcm16MonoWav(samples, SAMPLE_RATE)
  }

  private fun buildDuplicateWav(): ByteArray {
    // Punchy 220ms descending double buzz at 44100Hz
    val numSamples = (SAMPLE_RATE * 0.220).roundToInt()
    val seg1End = (SAMPLE_RATE * 0.085).roundToInt()
    val seg2Start = (SAMPLE_RATE * 0.120).roundToInt()
    val seg2End = (SAMPLE_RATE * 0.215).roundToInt()
    val fade = (SAMPLE_RATE * 0.005).roundToInt()
    val samples = ShortArray(numSamples)
    val norm = tanh(1.45 * 1.90)

    fun buzz(t: Double, freq: Double, idx: Int, segLen: Int): Double {
      val raw = sin(2.0 * PI * freq * t) +
        0.60 * sin(2.0 * PI * freq * 2.0 * t) +
        0.30 * sin(2.0 * PI * freq * 3.0 * t)
      val clipped = tanh(raw * 1.45) / norm
      val env = when {
        idx < fade -> idx.toDouble() / fade.toDouble()
        idx > segLen - fade -> (segLen - idx).toDouble() / fade.toDouble()
        else -> 1.0
      }
      return clipped * env * 0.95
    }

    for (i in 0 until numSamples) {
      val t = i.toDouble() / SAMPLE_RATE.toDouble()
      val value = when {
        i < seg1End -> buzz(t, 440.0, i, seg1End)
        i in seg2Start until seg2End -> buzz(t, 310.0, i - seg2Start, seg2End - seg2Start)
        else -> 0.0
      }
      val scaled = (value * Short.MAX_VALUE).roundToInt()
      samples[i] = scaled.coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
    }

    return encodePcm16MonoWav(samples, SAMPLE_RATE)
  }

  private fun encodePcm16MonoWav(samples: ShortArray, sampleRate: Int): ByteArray {
    val dataBytes = samples.size * 2
    val totalSize = 44 + dataBytes
    val out = ByteArray(totalSize)
    var pos = 0

    fun writeAscii(text: String) {
      for (ch in text) {
        out[pos++] = ch.code.toByte()
      }
    }

    fun writeIntLE(v: Int) {
      out[pos++] = (v and 0xFF).toByte()
      out[pos++] = ((v ushr 8) and 0xFF).toByte()
      out[pos++] = ((v ushr 16) and 0xFF).toByte()
      out[pos++] = ((v ushr 24) and 0xFF).toByte()
    }

    fun writeShortLE(v: Int) {
      out[pos++] = (v and 0xFF).toByte()
      out[pos++] = ((v ushr 8) and 0xFF).toByte()
    }

    val channels = 1
    val bitsPerSample = 16
    val byteRate = sampleRate * channels * bitsPerSample / 8
    val blockAlign = channels * bitsPerSample / 8

    writeAscii("RIFF")
    writeIntLE(36 + dataBytes)
    writeAscii("WAVE")
    writeAscii("fmt ")
    writeIntLE(16)
    writeShortLE(1) // PCM
    writeShortLE(channels)
    writeIntLE(sampleRate)
    writeIntLE(byteRate)
    writeShortLE(blockAlign)
    writeShortLE(bitsPerSample)
    writeAscii("data")
    writeIntLE(dataBytes)

    for (s in samples) {
      val v = s.toInt()
      out[pos++] = (v and 0xFF).toByte()
      out[pos++] = ((v ushr 8) and 0xFF).toByte()
    }

    return out
  }

  @Suppress("DEPRECATION")
  private fun processSquareHeic(
    sourcePath: String,
    outputDir: String,
    baseName: String,
    maxSize: Int,
    quality: Int
  ): Map<String, Any> {
    val cleanSrc = sourcePath.removePrefix("file://")
    val cleanDir = outputDir.removePrefix("file://")
    val srcFile = File(cleanSrc)
    if (!srcFile.exists()) {
      throw IllegalArgumentException("Source image does not exist: $cleanSrc")
    }

    val dirFile = File(cleanDir)
    if (!dirFile.exists()) {
      dirFile.mkdirs()
    }

    val targetMax = maxSize.coerceIn(256, 2048)
    val clampedQuality = quality.coerceIn(40, 95)

    val boundsOpts = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    BitmapFactory.decodeFile(srcFile.absolutePath, boundsOpts)
    val rawW = boundsOpts.outWidth
    val rawH = boundsOpts.outHeight
    if (rawW <= 0 || rawH <= 0) {
      throw IllegalStateException("Unable to decode image dimensions")
    }

    var sampleSize = 1
    val halfW = rawW / 2
    val halfH = rawH / 2
    while ((halfW / sampleSize) >= targetMax && (halfH / sampleSize) >= targetMax) {
      sampleSize *= 2
    }

    var decoded: Bitmap? = null
    var upright: Bitmap? = null
    var cropped: Bitmap? = null
    var scaled: Bitmap? = null
    var finalBitmap: Bitmap? = null

    try {
      val decodeOpts = BitmapFactory.Options().apply {
        inSampleSize = sampleSize
        inPreferredConfig = Bitmap.Config.ARGB_8888
      }
      decoded = BitmapFactory.decodeFile(srcFile.absolutePath, decodeOpts)
        ?: throw IllegalStateException("Failed to decode captured photo")

      val orientation = try {
        ExifInterface(srcFile.absolutePath).getAttributeInt(
          ExifInterface.TAG_ORIENTATION,
          ExifInterface.ORIENTATION_NORMAL
        )
      } catch (_: Throwable) {
        ExifInterface.ORIENTATION_NORMAL
      }

      val matrix = Matrix()
      var needsTransform = true
      when (orientation) {
        ExifInterface.ORIENTATION_ROTATE_90 -> matrix.postRotate(90f)
        ExifInterface.ORIENTATION_ROTATE_180 -> matrix.postRotate(180f)
        ExifInterface.ORIENTATION_ROTATE_270 -> matrix.postRotate(270f)
        ExifInterface.ORIENTATION_FLIP_HORIZONTAL -> matrix.preScale(-1f, 1f)
        ExifInterface.ORIENTATION_FLIP_VERTICAL -> matrix.preScale(1f, -1f)
        ExifInterface.ORIENTATION_TRANSPOSE -> {
          matrix.postRotate(90f)
          matrix.postScale(-1f, 1f)
        }
        ExifInterface.ORIENTATION_TRANSVERSE -> {
          matrix.postRotate(270f)
          matrix.postScale(-1f, 1f)
        }
        else -> needsTransform = false
      }

      upright = if (needsTransform) {
        Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
      } else {
        decoded
      }

      val w = upright.width
      val h = upright.height
      val side = minOf(w, h)
      val x = (w - side) / 2
      val y = (h - side) / 2
      cropped = if (w == h) {
        upright
      } else {
        Bitmap.createBitmap(upright, x, y, side, side)
      }

      // Multiple of 16 ensures broad Android HEVC encoder compatibility
      val finalSide = ((minOf(side, targetMax) / 16) * 16).coerceAtLeast(256)
      scaled = if (cropped.width != finalSide || cropped.height != finalSide) {
        Bitmap.createScaledBitmap(cropped, finalSide, finalSide, true)
      } else {
        cropped
      }

      val targetBitmap: Bitmap = if (scaled.config != Bitmap.Config.ARGB_8888) {
        scaled.copy(Bitmap.Config.ARGB_8888, false)
          ?: throw IllegalStateException("Failed to convert bitmap to ARGB_8888")
      } else {
        scaled
      }
      finalBitmap = targetBitmap

      val cleanBase = baseName.trim().ifEmpty { "parcel_${System.currentTimeMillis()}" }
      var outFile: File? = null
      var ext = "jpg"
      var mimeType = "image/jpeg"

      // Primary: HEIC via AndroidX HeifWriter (API 28+)
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        val heicFile = File(dirFile, "$cleanBase.heic")
        if (heicFile.exists()) heicFile.delete()
        var writer: HeifWriter? = null
        try {
          writer = HeifWriter.Builder(
            heicFile.absolutePath,
            finalSide,
            finalSide,
            HeifWriter.INPUT_MODE_BITMAP
          )
            .setQuality(clampedQuality)
            .setMaxImages(1)
            .build()
          writer.start()
          writer.addBitmap(targetBitmap)
          writer.stop(5000)
          if (heicFile.exists() && heicFile.length() > 0L) {
            outFile = heicFile
            ext = "heic"
            mimeType = "image/heic"
          } else {
            heicFile.delete()
          }
        } catch (_: Throwable) {
          try { heicFile.delete() } catch (_: Throwable) {}
        } finally {
          try { writer?.close() } catch (_: Throwable) {}
        }
      }

      // Fallback 1: WebP (small modern size when HEVC encoder unavailable)
      if (outFile == null) {
        val webpFile = File(dirFile, "$cleanBase.webp")
        if (webpFile.exists()) webpFile.delete()
        try {
          val webpFormat = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Bitmap.CompressFormat.WEBP_LOSSY
          } else {
            Bitmap.CompressFormat.WEBP
          }
          val ok = FileOutputStream(webpFile).use { out ->
            targetBitmap.compress(webpFormat, clampedQuality, out)
          }
          if (ok && webpFile.exists() && webpFile.length() > 0L) {
            outFile = webpFile
            ext = "webp"
            mimeType = "image/webp"
          } else {
            webpFile.delete()
          }
        } catch (_: Throwable) {
          try { webpFile.delete() } catch (_: Throwable) {}
        }
      }

      // Fallback 2: JPEG
      if (outFile == null) {
        val jpgFile = File(dirFile, "$cleanBase.jpg")
        if (jpgFile.exists()) jpgFile.delete()
        val ok = FileOutputStream(jpgFile).use { out ->
          targetBitmap.compress(Bitmap.CompressFormat.JPEG, clampedQuality, out)
        }
        if (!ok || !jpgFile.exists() || jpgFile.length() == 0L) {
          throw IllegalStateException("Failed to encode image as HEIC, WebP, or JPEG")
        }
        outFile = jpgFile
        ext = "jpg"
        mimeType = "image/jpeg"
      }

      return mapOf(
        "path" to outFile.absolutePath,
        "uri" to "file://${outFile.absolutePath}",
        "filename" to outFile.name,
        "extension" to ext,
        "mimeType" to mimeType,
        "width" to finalSide,
        "height" to finalSide,
        "sizeBytes" to outFile.length().toInt(),
        "format" to ext
      )
    } finally {
      val seen = HashSet<Bitmap>()
      for (bmp in listOfNotNull(finalBitmap, scaled, cropped, upright, decoded)) {
        if (seen.add(bmp) && !bmp.isRecycled) {
          try { bmp.recycle() } catch (_: Throwable) {}
        }
      }
    }
  }

  private fun releaseAll() {
    synchronized(lock) {
      try { mediaPool?.release() } catch (_: Throwable) {}
      try { notifPool?.release() } catch (_: Throwable) {}
      try { mediaToneGen?.release() } catch (_: Throwable) {}
      try { notifToneGen?.release() } catch (_: Throwable) {}
      try { ringToneGen?.release() } catch (_: Throwable) {}
      mediaPool = null
      notifPool = null
      mediaToneGen = null
      notifToneGen = null
      ringToneGen = null
      mediaSuccessId = 0
      mediaDuplicateId = 0
      notifSuccessId = 0
      notifDuplicateId = 0
      loadedMediaIds.clear()
      loadedNotifIds.clear()
      initialized = false
    }
  }

  companion object {
    private const val SAMPLE_RATE = 44100
    private const val SUCCESS_WAV_NAME = "scan_beeper_success_v1.wav"
    private const val DUPLICATE_WAV_NAME = "scan_beeper_duplicate_v1.wav"
  }
}
