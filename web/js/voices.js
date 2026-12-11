/**
 * voices.js — the narration catalogue, without a server.
 *
 * Generated from `intellistar/tts.py` by `tools/voices_js.py`; do not edit by
 * hand. The app still prefers `GET /api/tts/voices` when `server.py` is running
 * (the server is the authority), but a static host has no such endpoint, and a
 * setup screen with four voices is not the same product as one with sixty-three.
 *
 * `provider` decides how the voice is played: `edge` and `eas` need the server's
 * `/api/tts` proxy and fall back to Google in the same language without it;
 * `google` works straight from the browser.
 */

export const STATIC_VOICES = [
  {"id": "id-ID-GadisNeural", "label": "Gadis · Indonesia", "locale": "id-ID", "language": "id", "gender": "female", "provider": "edge", "group": "id"},
  {"id": "id-ID-ArdiNeural", "label": "Ardi · Indonesia", "locale": "id-ID", "language": "id", "gender": "male", "provider": "edge", "group": "id"},
  {"id": "jv-ID-SitiNeural", "label": "Siti · Jawa", "locale": "jv-ID", "language": "id", "gender": "female", "provider": "edge", "group": "id"},
  {"id": "jv-ID-DimasNeural", "label": "Dimas · Jawa", "locale": "jv-ID", "language": "id", "gender": "male", "provider": "edge", "group": "id"},
  {"id": "su-ID-TutiNeural", "label": "Tuti · Sunda", "locale": "su-ID", "language": "id", "gender": "female", "provider": "edge", "group": "id"},
  {"id": "su-ID-JajangNeural", "label": "Jajang · Sunda", "locale": "su-ID", "language": "id", "gender": "male", "provider": "edge", "group": "id"},
  {"id": "en-US-AriaNeural", "label": "Aria · English (US)", "locale": "en-US", "language": "en", "gender": "female", "provider": "edge", "group": "en"},
  {"id": "en-US-GuyNeural", "label": "Guy · English (US)", "locale": "en-US", "language": "en", "gender": "male", "provider": "edge", "group": "en"},
  {"id": "en-US-JennyNeural", "label": "Jenny · English (US)", "locale": "en-US", "language": "en", "gender": "female", "provider": "edge", "group": "en"},
  {"id": "en-US-ChristopherNeural", "label": "Christopher · English (US)", "locale": "en-US", "language": "en", "gender": "male", "provider": "edge", "group": "en"},
  {"id": "en-GB-SoniaNeural", "label": "Sonia · English (UK)", "locale": "en-GB", "language": "en", "gender": "female", "provider": "edge", "group": "en"},
  {"id": "en-GB-RyanNeural", "label": "Ryan · English (UK)", "locale": "en-GB", "language": "en", "gender": "male", "provider": "edge", "group": "en"},
  {"id": "en-GB-LibbyNeural", "label": "Libby · English (UK)", "locale": "en-GB", "language": "en", "gender": "female", "provider": "edge", "group": "en"},
  {"id": "en-AU-NatashaNeural", "label": "Natasha · English (AU)", "locale": "en-AU", "language": "en", "gender": "female", "provider": "edge", "group": "en"},
  {"id": "en-AU-WilliamNeural", "label": "William · English (AU)", "locale": "en-AU", "language": "en", "gender": "male", "provider": "edge", "group": "en"},
  {"id": "en-IN-NeerjaNeural", "label": "Neerja · English (IN)", "locale": "en-IN", "language": "en", "gender": "female", "provider": "edge", "group": "en"},
  {"id": "en-IN-PrabhatNeural", "label": "Prabhat · English (IN)", "locale": "en-IN", "language": "en", "gender": "male", "provider": "edge", "group": "en"},
  {"id": "ms-MY-YasminNeural", "label": "Yasmin · Bahasa Melayu", "locale": "ms-MY", "language": "ms", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "ms-MY-OsmanNeural", "label": "Osman · Bahasa Melayu", "locale": "ms-MY", "language": "ms", "gender": "male", "provider": "edge", "group": "other"},
  {"id": "fil-PH-BlessicaNeural", "label": "Blessica · Filipino", "locale": "fil-PH", "language": "fil", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "fil-PH-AngeloNeural", "label": "Angelo · Filipino", "locale": "fil-PH", "language": "fil", "gender": "male", "provider": "edge", "group": "other"},
  {"id": "th-TH-PremwadeeNeural", "label": "Premwadee · ไทย", "locale": "th-TH", "language": "th", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "vi-VN-HoaiMyNeural", "label": "HoaiMy · Tiếng Việt", "locale": "vi-VN", "language": "vi", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "hi-IN-SwaraNeural", "label": "Swara · हिन्दी", "locale": "hi-IN", "language": "hi", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "ta-IN-PallaviNeural", "label": "Pallavi · தமிழ்", "locale": "ta-IN", "language": "ta", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "ja-JP-NanamiNeural", "label": "Nanami · 日本語", "locale": "ja-JP", "language": "ja", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "ja-JP-KeitaNeural", "label": "Keita · 日本語", "locale": "ja-JP", "language": "ja", "gender": "male", "provider": "edge", "group": "other"},
  {"id": "ko-KR-SunHiNeural", "label": "SunHi · 한국어", "locale": "ko-KR", "language": "ko", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "ko-KR-InJoonNeural", "label": "InJoon · 한국어", "locale": "ko-KR", "language": "ko", "gender": "male", "provider": "edge", "group": "other"},
  {"id": "zh-CN-XiaoxiaoNeural", "label": "Xiaoxiao · 中文", "locale": "zh-CN", "language": "zh", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "zh-CN-YunxiNeural", "label": "Yunxi · 中文", "locale": "zh-CN", "language": "zh", "gender": "male", "provider": "edge", "group": "other"},
  {"id": "zh-TW-HsiaoChenNeural", "label": "HsiaoChen · 國語", "locale": "zh-TW", "language": "zh", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "es-ES-ElviraNeural", "label": "Elvira · Español", "locale": "es-ES", "language": "es", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "es-MX-DaliaNeural", "label": "Dalia · Español (MX)", "locale": "es-MX", "language": "es", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "fr-FR-DeniseNeural", "label": "Denise · Français", "locale": "fr-FR", "language": "fr", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "fr-FR-HenriNeural", "label": "Henri · Français", "locale": "fr-FR", "language": "fr", "gender": "male", "provider": "edge", "group": "other"},
  {"id": "de-DE-KatjaNeural", "label": "Katja · Deutsch", "locale": "de-DE", "language": "de", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "de-DE-ConradNeural", "label": "Conrad · Deutsch", "locale": "de-DE", "language": "de", "gender": "male", "provider": "edge", "group": "other"},
  {"id": "it-IT-ElsaNeural", "label": "Elsa · Italiano", "locale": "it-IT", "language": "it", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "pt-BR-FranciscaNeural", "label": "Francisca · Português (BR)", "locale": "pt-BR", "language": "pt", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "pt-PT-RaquelNeural", "label": "Raquel · Português (PT)", "locale": "pt-PT", "language": "pt", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "nl-NL-FennaNeural", "label": "Fenna · Nederlands", "locale": "nl-NL", "language": "nl", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "sv-SE-SofieNeural", "label": "Sofie · Svenska", "locale": "sv-SE", "language": "sv", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "da-DK-ChristelNeural", "label": "Christel · Dansk", "locale": "da-DK", "language": "da", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "nb-NO-PernilleNeural", "label": "Pernille · Norsk", "locale": "nb-NO", "language": "no", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "fi-FI-NooraNeural", "label": "Noora · Suomi", "locale": "fi-FI", "language": "fi", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "pl-PL-ZofiaNeural", "label": "Zofia · Polski", "locale": "pl-PL", "language": "pl", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "cs-CZ-VlastaNeural", "label": "Vlasta · Čeština", "locale": "cs-CZ", "language": "cs", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "tr-TR-EmelNeural", "label": "Emel · Türkçe", "locale": "tr-TR", "language": "tr", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "ru-RU-SvetlanaNeural", "label": "Svetlana · Русский", "locale": "ru-RU", "language": "ru", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "uk-UA-PolinaNeural", "label": "Polina · Українська", "locale": "uk-UA", "language": "uk", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "ar-SA-ZariyahNeural", "label": "Zariyah · العربية", "locale": "ar-SA", "language": "ar", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "he-IL-HilaNeural", "label": "Hila · עברית", "locale": "he-IL", "language": "he", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "el-GR-AthinaNeural", "label": "Athina · Ελληνικά", "locale": "el-GR", "language": "el", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "ro-RO-AlinaNeural", "label": "Alina · Română", "locale": "ro-RO", "language": "ro", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "hu-HU-NoemiNeural", "label": "Noemi · Magyar", "locale": "hu-HU", "language": "hu", "gender": "female", "provider": "edge", "group": "other"},
  {"id": "james", "label": "[VT] James · EAS Tools", "locale": "en-US", "language": "en", "gender": "male", "provider": "eas", "group": "en"},
  {"id": "kate", "label": "[VT] Kate · EAS Tools", "locale": "en-US", "language": "en", "gender": "female", "provider": "eas", "group": "en"},
  {"id": "paul", "label": "[VT] Paul · EAS Tools", "locale": "en-US", "language": "en", "gender": "male", "provider": "eas", "group": "en"},
  {"id": "julie", "label": "[VT] Julie · EAS Tools", "locale": "en-US", "language": "en", "gender": "female", "provider": "eas", "group": "en"},
  {"id": "id", "label": "Google · Indonesia", "locale": "id", "language": "id", "gender": "female", "provider": "google", "group": "id"},
  {"id": "en-US", "label": "Google · English (US)", "locale": "en-US", "language": "en", "gender": "female", "provider": "google", "group": "en"},
  {"id": "en-GB", "label": "Google · English (UK)", "locale": "en-GB", "language": "en", "gender": "female", "provider": "google", "group": "en"},
];
