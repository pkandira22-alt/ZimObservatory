import { GoogleGenAI } from '@google/genai';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
export const FALLBACK_GEMINI_MODELS = ['gemini-4-hydrogen', 'gemini-3.1-flash-lite'];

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

export async function checkGeminiModelStatus({
  apiKey,
  models = FALLBACK_GEMINI_MODELS,
} = {}) {
  const ai = createGeminiClient(apiKey);
  const candidates = Array.isArray(models) && models.length ? models : FALLBACK_GEMINI_MODELS;
  let lastError = null;
  for (const model of candidates) {
    try {
      await ai.models.get({ model });
      return { configured: true, available: true, model };
    } catch (error) {
      lastError = error;
    }
  }
  const status = Number(lastError?.status || lastError?.statusCode || 0);
  return {
    configured: true,
    available: false,
    error: status
      ? `Gemini rejected the model availability check (HTTP ${status}).`
      : (lastError?.message || 'Gemini could not be reached from the backend.'),
  };
}

export async function streamGeminiCopilot({
  apiKey,
  model = DEFAULT_GEMINI_MODEL,
  systemInstruction,
  contents,
}) {
  const ai = createGeminiClient(apiKey);
  const isGemini4Series = /^gemini-4-/.test(String(model));
  const config = {
    systemInstruction,
    ...(isGemini4Series ? {} : { temperature: 0.2 }),
  };
  return ai.models.generateContentStream({
    model,
    contents,
    config,
  });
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
      await new Promise((resolve) => setTimeout(resolve, 1000));
      uploaded = await ai.files.get({ name: remoteFileName });
    }
    if (uploaded.state !== 'ACTIVE' || !uploaded.uri) {
      throw new Error('Gemini did not make the uploaded file available for analysis.');
    }

    const candidates = Array.isArray(models) && models.length ? models : FALLBACK_GEMINI_MODELS;
    let lastGenErr = null;
    for (const model of candidates) {
      try {
        const response = await ai.models.generateContent({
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
          config: {
            responseMimeType: 'application/json',
          },
        });
        const text = (response.text ?? '').trim();
        if (text) {
          analysisText = text;
          break;
        }
        lastGenErr = new Error('Gemini returned no evidence analysis.');
      } catch (err) {
        lastGenErr = err;
      }
    }
    if (!analysisText) {
      throw lastGenErr || new Error('Gemini evidence analysis failed.');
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
