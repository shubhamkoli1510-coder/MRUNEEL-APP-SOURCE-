package com.mruneel.assistant

import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.ai.edge.litertlm.Conversation
import com.google.ai.edge.litertlm.Engine
import com.google.ai.edge.litertlm.EngineConfig
import java.io.File
import java.util.concurrent.Executors

/**
 * Local-only LiteRT-LM bridge.
 *
 * The model is deliberately not bundled in the APK. It must be installed at
 * filesDir/models/mruneel.litertlm by a future, verified model-import flow.
 * All engine and conversation operations are serialized on one worker thread.
 */
@CapacitorPlugin(name = "LocalBrain")
class LocalBrainPlugin : Plugin() {
    private val worker = Executors.newSingleThreadExecutor()
    private var engine: Engine? = null
    private var conversation: Conversation? = null

    private fun modelFile(): File = File(File(getContext().filesDir, "models"), "mruneel.litertlm")

    @PluginMethod
    fun getStatus(call: PluginCall) {
        val model = modelFile()
        val result = JSObject()
        result.put("available", model.isFile && model.length() > 0L)
        result.put("initialized", engine != null && conversation != null)
        result.put("modelInstalled", model.isFile && model.length() > 0L)
        result.put("modelBytes", if (model.isFile) model.length() else 0L)
        result.put("provider", "local-model")
        call.resolve(result)
    }

    @PluginMethod
    fun initialize(call: PluginCall) {
        worker.execute {
            try {
                if (engine != null && conversation != null) {
                    resolveStatus(call, true, "Local brain is already initialized")
                    return@execute
                }

                val model = modelFile()
                if (!model.isFile || model.length() <= 0L) {
                    resolveStatus(call, false, "No local model installed. Import a verified .litertlm model first.")
                    return@execute
                }

                val candidate = Engine(EngineConfig(
                    modelPath = model.absolutePath,
                    cacheDir = getContext().cacheDir.absolutePath
                ))
                var initialized = false
                try {
                    candidate.initialize()
                    initialized = true
                    val chat = candidate.createConversation()
                    engine = candidate
                    conversation = chat
                    resolveStatus(call, true, "Local brain initialized")
                } catch (error: Exception) {
                    // LiteRT-LM requires that an Engine whose initialize() failed
                    // is not closed. Close only after successful initialization.
                    if (initialized) {
                        try {
                            candidate.close()
                        } catch (_: Exception) {
                        }
                    }
                    throw error
                }
            } catch (error: Exception) {
                call.reject("Local brain initialization failed: ${error.message ?: "unknown error"}")
            }
        }
    }

    @PluginMethod
    fun generate(call: PluginCall) {
        val prompt = call.getString("prompt")?.trim().orEmpty()
        if (prompt.isEmpty() || prompt.length > 12000) {
            call.reject("Prompt must contain 1 to 12000 characters")
            return
        }

        worker.execute {
            try {
                val activeConversation = conversation
                    ?: throw IllegalStateException("Local brain is not initialized")
                val response = activeConversation.sendMessage(prompt)
                val result = JSObject()
                result.put("text", response.toString())
                result.put("provider", "local-model")
                result.put("offline", true)
                call.resolve(result)
            } catch (error: Exception) {
                call.reject("Local model generation failed: ${error.message ?: "unknown error"}")
            }
        }
    }

    private fun resolveStatus(call: PluginCall, ready: Boolean, message: String) {
        val result = JSObject()
        result.put("ready", ready)
        result.put("message", message)
        call.resolve(result)
    }

    override fun handleOnDestroy() {
        worker.execute {
            try {
                conversation?.close()
            } catch (_: Exception) {
            } finally {
                conversation = null
            }
            try {
                engine?.close()
            } catch (_: Exception) {
            } finally {
                engine = null
            }
            worker.shutdown()
        }
        super.handleOnDestroy()
    }
}
