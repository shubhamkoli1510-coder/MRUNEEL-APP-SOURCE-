package com.mruneel.assistant.service

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.VibrationEffect
import android.os.Vibrator
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import androidx.core.app.NotificationCompat
import java.util.Locale

/**
 * Explicitly started wake-word service. A single recognizer owns the microphone;
 * it is destroyed before the command recognizer is allowed to start.
 */
class WakeWordForegroundService : Service() {
    companion object {
        const val ACTION_WAKE_WORD = "com.mruneel.assistant.WAKE_WORD_DETECTED"
        private const val CHANNEL_ID = "jarvis_service_channel"
        private const val NOTIFICATION_ID = 1001
    }

    private var speechRecognizer: SpeechRecognizer? = null
    private var recognizerIntent: Intent? = null
    private val mainHandler = Handler(Looper.getMainLooper())
    private var isListening = false
    private var wakeWordTriggered = false
    private var serviceStarted = false
    private var onDeviceRecognizerSelected = false
    private var systemProviderFallbackAttempted = false
    private val wakeLanguages = arrayOf("mr-IN", "hi-IN", "en-IN", "en-US")
    private var wakeLanguageIndex = 0
    private var restartAttempts = 0
    private var restartRunnable: Runnable? = null

    private val wakePatterns = listOf(
        "jarvis", "jarvis assistant", "जार्विस", "जार्विस असिस्टंट",
        "जार्विस", "जार्वीस", "जारविस", "हे जार्विस"
    )

    override fun onCreate() {
        super.onCreate()
        createNotificationChannel()
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (serviceStarted) return START_NOT_STICKY
        serviceStarted = true
        onDeviceRecognizerSelected = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S &&
            SpeechRecognizer.isOnDeviceRecognitionAvailable(this)
        startForeground(NOTIFICATION_ID, createNotification())
        mainHandler.post {
            if (!wakeWordTriggered) {
                initSpeechRecognizer()
                startListening()
            }
        }
        return START_NOT_STICKY
    }

    private fun initSpeechRecognizer() {
        if (!SpeechRecognizer.isRecognitionAvailable(this)) {
            stopSelf()
            return
        }
        releaseRecognizer()
        speechRecognizer = if (onDeviceRecognizerSelected) {
            SpeechRecognizer.createOnDeviceSpeechRecognizer(this)
        } else {
            SpeechRecognizer.createSpeechRecognizer(this)
        }
        val language = wakeLanguages[wakeLanguageIndex]
        recognizerIntent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, language)
            // Do not force offline mode: many devices have no installed offline Marathi pack.
            putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, false)
            putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, packageName)
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
        }

        speechRecognizer?.setRecognitionListener(object : RecognitionListener {
            override fun onReadyForSpeech(params: Bundle?) { isListening = true }
            override fun onBeginningOfSpeech() {}
            override fun onRmsChanged(rmsdB: Float) {}
            override fun onBufferReceived(buffer: ByteArray?) {}
            override fun onEndOfSpeech() { isListening = false }

            override fun onError(error: Int) {
                isListening = false
                when (error) {
                    SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED,
                    SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE -> {
                        if (wakeLanguageIndex < wakeLanguages.lastIndex) {
                            wakeLanguageIndex++
                            restartAttempts = 0
                            restartRecognizer(400L)
                        } else if (onDeviceRecognizerSelected && !systemProviderFallbackAttempted) {
                            // Device-level availability does not mean every language pack is installed.
                            onDeviceRecognizerSelected = false
                            systemProviderFallbackAttempted = true
                            wakeLanguageIndex = 0
                            restartAttempts = 0
                            restartRecognizer(500L)
                        } else {
                            // Keep the service recoverable without hammering the provider.
                            restartRecognizer(5000L)
                        }
                    }
                    SpeechRecognizer.ERROR_RECOGNIZER_BUSY -> {
                        restartAttempts++
                        restartRecognizer((900L * restartAttempts).coerceAtMost(4000L))
                    }
                    SpeechRecognizer.ERROR_SERVER_DISCONNECTED,
                    SpeechRecognizer.ERROR_NETWORK,
                    SpeechRecognizer.ERROR_NETWORK_TIMEOUT -> {
                        if (onDeviceRecognizerSelected && !systemProviderFallbackAttempted) {
                            // The offline recognizer can be present without a downloaded
                            // Marathi model. Fall back to the system provider once.
                            onDeviceRecognizerSelected = false
                            systemProviderFallbackAttempted = true
                            wakeLanguageIndex = 0
                            restartAttempts = 0
                            restartRecognizer(500L)
                        } else {
                            restartAttempts++
                            restartRecognizer((2000L * restartAttempts).coerceAtMost(8000L))
                        }
                    }
                    else -> restartRecognizer(900L)
                }
            }

            override fun onResults(results: Bundle?) {
                isListening = false
                checkMatches(results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION))
                if (!wakeWordTriggered) {
                    restartAttempts = 0
                    scheduleRestart(450L)
                }
            }

            override fun onPartialResults(partialResults: Bundle?) {
                checkMatches(partialResults?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION))
            }

            override fun onEvent(eventType: Int, params: Bundle?) {}
        })
    }

    private fun scheduleRestart(delayMs: Long) {
        if (wakeWordTriggered) return
        restartRunnable?.let { mainHandler.removeCallbacks(it) }
        val task = Runnable {
            restartRunnable = null
            startListening()
        }
        restartRunnable = task
        mainHandler.postDelayed(task, delayMs)
    }

    private fun restartRecognizer(delayMs: Long) {
        if (wakeWordTriggered) return
        restartRunnable?.let { mainHandler.removeCallbacks(it) }
        releaseRecognizer()
        val task = Runnable {
            restartRunnable = null
            if (!wakeWordTriggered) {
                initSpeechRecognizer()
                startListening()
            }
        }
        restartRunnable = task
        mainHandler.postDelayed(task, delayMs)
    }

    private fun releaseRecognizer() {
        isListening = false
        try { speechRecognizer?.cancel() } catch (_: Exception) {}
        try { speechRecognizer?.destroy() } catch (_: Exception) {}
        speechRecognizer = null
        recognizerIntent = null
    }

    private fun startListening() {
        if (wakeWordTriggered || isListening || speechRecognizer == null || recognizerIntent == null) return
        try {
            isListening = true
            speechRecognizer?.startListening(recognizerIntent)
        } catch (_: Exception) {
            isListening = false
            restartRecognizer(1500L)
        }
    }

    private fun checkMatches(matches: ArrayList<String>?) {
        if (wakeWordTriggered || matches == null) return
        for (spokenText in matches) {
            val lower = spokenText.lowercase(Locale.ROOT)
            if (wakePatterns.any { pattern -> lower.contains(pattern) }) {
                onWakeWordDetected(spokenText)
                return
            }
        }
    }

    private fun onWakeWordDetected(spokenText: String) {
        if (wakeWordTriggered) return
        wakeWordTriggered = true
        restartRunnable?.let { mainHandler.removeCallbacks(it) }
        restartRunnable = null
        mainHandler.removeCallbacksAndMessages(null)
        releaseRecognizer()
        triggerHapticFeedback()
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        // Broadcast only after the wake recognizer has been cancelled and destroyed.
        sendBroadcast(
            Intent(ACTION_WAKE_WORD)
                .setPackage(packageName)
                .putExtra("transcript", spokenText)
        )
    }

    private fun triggerHapticFeedback() {
        try {
            val vibrator = getSystemService(Context.VIBRATOR_SERVICE) as? Vibrator
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 80, 50, 100), -1))
            } else {
                @Suppress("DEPRECATION")
                vibrator?.vibrate(120)
            }
        } catch (_: Exception) {}
    }

    private fun createNotification(): Notification {
        val notificationIntent = packageManager.getLaunchIntentForPackage(packageName)
        val pendingIntent = notificationIntent?.let {
            PendingIntent.getActivity(
                this, 0, it,
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) PendingIntent.FLAG_IMMUTABLE else 0
            )
        }
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle("JARVIS AI Active")
            .setContentText(if (onDeviceRecognizerSelected) "On-device speech provider • Say 'Jarvis'" else "System speech provider • network may be required • Say 'Jarvis'")
            .setSmallIcon(android.R.drawable.ic_btn_speak_now)
            .setContentIntent(pendingIntent)
            .setOngoing(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .build()
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "JARVIS Background Assistant Service",
                NotificationManager.IMPORTANCE_LOW
            )
            getSystemService(NotificationManager::class.java)?.createNotificationChannel(channel)
        }
    }

    override fun onDestroy() {
        wakeWordTriggered = true
        restartRunnable?.let { mainHandler.removeCallbacks(it) }
        restartRunnable = null
        mainHandler.removeCallbacksAndMessages(null)
        releaseRecognizer()
        super.onDestroy()
    }

    override fun onBind(intent: Intent?): IBinder? = null
}
