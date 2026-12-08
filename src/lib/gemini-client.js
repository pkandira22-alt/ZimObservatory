import { GoogleGenAI, ThinkingLevel } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

const MODEL_OVERLOAD_COOLDOWN_MS = 90 * 1000;
const modelCooldownUntil = new Map();

export function createGeminiClient(apiKey = process.env.GEMINI_API_KEY || process.env.GEMINIKEY) {
  const trimmed = String(apiKey || '').trim();
  if (!trimmed) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey: trimmed,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function extractGeminiErrorInfo(error) {
  const rawMessage = String(error?.message || error || '').trim();
  let status = Number(error?.status || error?.statusCode || error?.code || 0);
  let parsedMessage = rawMessage;
  let apiStatus = '';

  if (rawMessage.startsWith('{') && rawMessage.endsWith('}')) {
    try {
      const parsed = JSON.parse(rawMessage);
      const nested = parsed?.error && typeof parsed.error === 'object' ? parsed.error : parsed;
      if (nested?.code && !status) status = Number(nested.code) || 0;
      if (typeof nested?.message === 'string' && nested.message.trim()) {
        parsedMessage = nested.message.trim();
      }
      if (typeof nested?.status === 'string') {
        apiStatus = nested.status.trim().toUpperCase();
      }
    } catch {
      // Keep rawMessage when not valid JSON
    }
  }

  const lower = `${parsedMessage} ${apiStatus}`.toLowerCase();
  const isTimeout =
    error?.name === 'AbortError' ||
    error?.name === 'TimeoutError' ||
    lower.includes('timed out') ||
    lower.includes('timeout');
  const overloaded =
    status === 503 ||
    status === 429 ||
    apiStatus === 'UNAVAILABLE' ||
    apiStatus === 'RESOURCE_EXHAUSTED' ||
    lower.includes('high demand') ||
    lower.includes('overloaded') ||
    lower.includes('temporarily unavailable') ||
    lower.includes('resource exhausted') ||
    isTimeout;
  const retryable =
    overloaded ||
    status === 404 ||
    status >= 500 ||
    status === 0;

  let friendlyMessage = parsedMessage || 'Gemini could not complete the request.';
  if (isTimeout) {
    friendlyMessage = 'The AI model took too long to respond. Please try again.';
  } else if (status === 503 || apiStatus === 'UNAVAILABLE' || lower.includes('high demand')) {
    friendlyMessage = 'The AI model is experiencing temporary high demand. Please retry in a moment.';
  } else if (status === 429 || apiStatus === 'RESOURCE_EXHAUSTED') {
    friendlyMessage = 'The AI service is temporarily rate-limited. Please retry in a moment.';
  } else if (status === 401 || status === 403) {
    friendlyMessage = 'The server AI credentials were rejected by Gemini.';
  }

  return {
    status,
    apiStatus,
    rawMessage,
    message: friendlyMessage,
    retryable,
    overloaded,
    isTimeout,
  };
}

export function recordGeminiModelOverload(model, cooldownMs = MODEL_OVERLOAD_COOLDOWN_MS) {
  if (!model) return;
  modelCooldownUntil.set(String(model), Date.now() + Math.max(5000, Number(cooldownMs) || MODEL_OVERLOAD_COOLDOWN_MS));
}

export function clearGeminiModelOverload(model) {
  if (!model) return;
  modelCooldownUntil.delete(String(model));
}

export function prioritizeGeminiModels(models = FALLBACK_GEMINI_MODELS) {
  const unique = [...new Set((Array.isArray(models) && models.length ? models : FALLBACK_GEMINI_MODELS).filter(Boolean))];
  const now = Date.now();
  const healthy = [];
  const cooling = [];
  for (const model of unique) {
    const until = modelCooldownUntil.get(model) || 0;
    if (until > now) {
      cooling.push({ model, until });
    } else {
      if (until) modelCooldownUntil.delete(model);
      healthy.push(model);
    }
  }
  cooling.sort((a, b) => a.until - b.until);
  return [...healthy, ...cooling.map((item) => item.model)];
}

export function buildGeminiGenerationConfig({
  model = DEFAULT_GEMINI_MODEL,
  systemInstruction,
  interactive = true,
  thinkingLevel = null,
  temperature = 0.2,
  responseMimeType,
} = {}) {
  const isGemini4Series = /^gemini-4-/.test(String(model));
  const config = {};
  if (systemInstruction) config.systemInstruction = systemInstruction;
  if (responseMimeType) config.responseMimeType = responseMimeType;
  if (isGemini4Series) {
    const resolvedLevel = thinkingLevel && ThinkingLevel[thinkingLevel]
      ? ThinkingLevel[thinkingLevel]
      : (interactive ? ThinkingLevel.LOW : null);
    if (resolvedLevel) {
      config.thinkingConfig = { thinkingLevel: resolvedLevel };
    }
  } else if (typeof temperature === 'number') {
    config.temperature = temperature;
  }
  return config;
}

export function withGeminiTimeout(promise, timeoutMs, label = 'Gemini request') {
  if (!timeoutMs || timeoutMs <= 0) return promise;
  let timer = null;
  const timeoutPromise = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} timed out after ${Math.round(timeoutMs / 1000)}s.`);
      err.name = 'TimeoutError';
      err.status = 504;
      reject(err);
    }, timeoutMs);
  });
  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

export async function sleepMs(ms) {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export async function executeWithGeminiFailover({
  models = FALLBACK_GEMINI_MODELS,
  maxBackoffRetries = 3,
  maxTotalMs = 48000,
  runModel,
}) {
  const startedAt = Date.now();
  const baseModels = prioritizeGeminiModels(models);
  const preferredRetryModel = baseModels.includes('gemini-3.1-flash-lite')
    ? 'gemini-3.1-flash-lite'
    : baseModels[0];

  let lastInfo = {
    status: 0,
    message: 'Gemini could not complete the request.',
    rawMessage: '',
    retryable: true,
    overloaded: false,
  };

  for (let pass = 0; pass <= maxBackoffRetries; pass += 1) {
    const passModels = pass === 0
      ? baseModels
      : [preferredRetryModel, ...baseModels.filter((m) => m !== preferredRetryModel)];
    let sawRetryableInPass = false;

    for (const model of passModels) {
      const elapsed = Date.now() - startedAt;
      if (pass > 0 && elapsed >= maxTotalMs) {
        const err = new Error(lastInfo.message || 'The AI model is experiencing temporary high demand. Please retry in a moment.');
        err.geminiInfo = lastInfo;
        throw err;
      }

      try {
        const value = await runModel(model, pass);
        clearGeminiModelOverload(model);
        return { value, model };
      } catch (error) {
        const info = extractGeminiErrorInfo(error);
        lastInfo = info;
        console.error(`Gemini request failed (${model}, attempt ${pass + 1}):`, info.rawMessage || info.message);
        if (info.overloaded) {
          recordGeminiModelOverload(model);
        }
        if (!info.retryable) {
          const fatal = new Error(info.message || 'Gemini request failed.');
          fatal.geminiInfo = info;
          throw fatal;
        }
        sawRetryableInPass = true;
      }
    }

    if (!sawRetryableInPass || pass >= maxBackoffRetries) break;
    const remaining = maxTotalMs - (Date.now() - startedAt);
    if (remaining <= 2500) break;
    const backoffMs = Math.min(3000, 700 * Math.pow(2, pass)) + Math.floor(Math.random() * 250);
    await sleepMs(Math.min(backoffMs, remaining - 1500));
  }

  const finalError = new Error(lastInfo.message || 'Gemini could not complete the request.');
  finalError.geminiInfo = lastInfo;
  throw finalError;
}

export async function checkGeminiModelStatus({
  apiKey,
  models = FALLBACK_GEMINI_MODELS,
} = {}) {
  const ai = createGeminiClient(apiKey);
  const candidates = prioritizeGeminiModels(models);
  let lastError = null;
  for (const model of candidates) {
    try {
      await withGeminiTimeout(ai.models.get({ model }), 10000, `Gemini model check (${model})`);
      return { configured: true, available: true, model };
    } catch (error) {
      lastError = error;
    }
  }
  const info = extractGeminiErrorInfo(lastError);
  return {
    configured: true,
    available: false,
    error: info.status
      ? `Gemini rejected the model availability check (HTTP ${info.status}).`
      : info.message,
  };
}

export async function streamGeminiCopilot({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  systemInstruction,
  contents,
  timeoutMs = 25000,
}) {
  const ai = createGeminiClient(apiKey);
  const config = buildGeminiGenerationConfig({
    model,
    systemInstruction,
    interactive: true,
    temperature: 0.2,
  });
  return withGeminiTimeout(
    ai.models.generateContentStream({
      model,
      contents,
      config,
    }),
    timeoutMs,
    `Gemini stream (${model})`
  );
}

export async function analyzeEvidenceFileWithGemini({
  apiKey,
  filePath,
  mimeType,
  displayName,
  prompt,
  models = FALLBACK_GEMINI_MODELS,
}) {
  const ai = createGeminiClient(apiKey);
  let remoteFileName = null;
  let cleanupWarning = '';
  let analysisText = '';
  let analysisError = null;

  try {
    let uploaded = await ai.files.upload({
      file: filePath,
      config: {
        mimeType,
        displayName,
      },
    });
    if (!uploaded?.name || !/^files\/[a-zA-Z0-9-]+$/.test(uploaded.name)) {
      throw new Error('Gemini returned invalid file metadata.');
    }
    remoteFileName = uploaded.name;

    for (let attempt = 0; uploaded.state === 'PROCESSING' && attempt < 30; attempt += 1) {
      await sleepMs(1000);
      uploaded = await ai.files.get({ name: remoteFileName });
    }
    if (uploaded.state !== 'ACTIVE' || !uploaded.uri) {
      throw new Error('Gemini did not make the uploaded file available for analysis.');
    }

    const candidates = prioritizeGeminiModels(models);
    let lastGenErr = null;
    for (const model of candidates) {
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const config = buildGeminiGenerationConfig({
            model,
            interactive: true,
            responseMimeType: 'application/json',
          });
          const response = await withGeminiTimeout(
            ai.models.generateContent({
              model,
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: prompt },
                    { fileData: { mimeType, fileUri: uploaded.uri } },
                  ],
                },
              ],
              config,
            }),
            35000,
            `Gemini evidence analysis (${model})`
          );
          const text = (response.text ?? '').trim();
          if (text) {
            clearGeminiModelOverload(model);
            analysisText = text;
            break;
          }
          lastGenErr = new Error('Gemini returned no evidence analysis.');
        } catch (err) {
          lastGenErr = err;
          const info = extractGeminiErrorInfo(err);
          if (info.overloaded) {
            recordGeminiModelOverload(model);
            if (attempt === 0 && candidates.length === 1) {
              await sleepMs(900);
              continue;
            }
          }
          break;
        }
      }
      if (analysisText) break;
    }
    if (!analysisText) {
      const info = extractGeminiErrorInfo(lastGenErr);
      throw new Error(info.message || 'Gemini evidence analysis failed.');
    }
  } catch (error) {
    analysisError = error;
  } finally {
    if (remoteFileName) {
      try {
        await ai.files.delete({ name: remoteFileName });
      } catch {
        cleanupWarning =
          'Gemini temporary-file deletion could not be confirmed; Google may retain the file for up to 48 hours.';
      }
    }
  }

  return { analysisText, analysisError, cleanupWarning };
}
