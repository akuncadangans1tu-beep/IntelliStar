"""Narration voices: one catalogue, several free providers, one fallback chain.

Every provider here is keyless and free:

- **Edge neural** (`intellistar.edgetts`) — Microsoft's Read Aloud voices, 300+
  across 75+ languages including Indonesian, Javanese, and Sundanese. The most
  natural of the free options; reached through this server because the browser
  cannot open that WebSocket.
- **EAS Tools** (`EasTtsClient`) — the community VoiceText service behind the
  [VT] James voice. 50 renders per day per IP, so it is an option rather than
  the default.
- **Google Translate** (`translate_tts`) — the last resort: many languages,
  robotic, but it has been up for a decade.

A voice id names its provider, and every voice also knows how to downgrade: a
neural voice falls back to Google in the same language, so a blocked service
costs quality, never the narration.
"""

from __future__ import annotations

import re
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass, asdict
from typing import Any, Callable

from .edgetts import EdgeTtsClient, EdgeTtsError, is_edge_voice, voice_locale
from .upstream import (
    TTS_MAX_CHARS,
    EasTtsClient,
    UpstreamError,
    USER_AGENT,
    ValidationError,
)

GOOGLE_TTS_URL = "https://translate.google.com/translate_tts"
GOOGLE_CHUNK = 190


@dataclass(frozen=True)
class Voice:
    """One selectable narrator."""

    id: str
    label: str
    locale: str
    language: str
    gender: str
    provider: str

    @property
    def group(self) -> str:
        if self.language == "id":
            return "id"
        if self.language == "en":
            return "en"
        return "other"

    def as_dict(self) -> dict[str, Any]:
        payload = asdict(self)
        payload["group"] = self.group
        return payload


# A curated slice of Microsoft's catalogue: the voices worth offering in a
# weather broadcast, not all 300. Indonesian first, because that is the app's
# home language, then English, then the wider world.
EDGE_VOICES: tuple[Voice, ...] = (
    # Indonesian and its siblings
    Voice("id-ID-GadisNeural", "Gadis · Indonesia", "id-ID", "id", "female", "edge"),
    Voice("id-ID-ArdiNeural", "Ardi · Indonesia", "id-ID", "id", "male", "edge"),
    Voice("jv-ID-SitiNeural", "Siti · Jawa", "jv-ID", "id", "female", "edge"),
    Voice("jv-ID-DimasNeural", "Dimas · Jawa", "jv-ID", "id", "male", "edge"),
    Voice("su-ID-TutiNeural", "Tuti · Sunda", "su-ID", "id", "female", "edge"),
    Voice("su-ID-JajangNeural", "Jajang · Sunda", "su-ID", "id", "male", "edge"),
    # English
    Voice("en-US-AriaNeural", "Aria · English (US)", "en-US", "en", "female", "edge"),
    Voice("en-US-GuyNeural", "Guy · English (US)", "en-US", "en", "male", "edge"),
    Voice("en-US-JennyNeural", "Jenny · English (US)", "en-US", "en", "female", "edge"),
    Voice("en-US-ChristopherNeural", "Christopher · English (US)", "en-US", "en", "male", "edge"),
    Voice("en-GB-SoniaNeural", "Sonia · English (UK)", "en-GB", "en", "female", "edge"),
    Voice("en-GB-RyanNeural", "Ryan · English (UK)", "en-GB", "en", "male", "edge"),
    Voice("en-GB-LibbyNeural", "Libby · English (UK)", "en-GB", "en", "female", "edge"),
    Voice("en-AU-NatashaNeural", "Natasha · English (AU)", "en-AU", "en", "female", "edge"),
    Voice("en-AU-WilliamNeural", "William · English (AU)", "en-AU", "en", "male", "edge"),
    Voice("en-IN-NeerjaNeural", "Neerja · English (IN)", "en-IN", "en", "female", "edge"),
    Voice("en-IN-PrabhatNeural", "Prabhat · English (IN)", "en-IN", "en", "male", "edge"),
    # The rest of the neighbourhood
    Voice("ms-MY-YasminNeural", "Yasmin · Bahasa Melayu", "ms-MY", "ms", "female", "edge"),
    Voice("ms-MY-OsmanNeural", "Osman · Bahasa Melayu", "ms-MY", "ms", "male", "edge"),
    Voice("fil-PH-BlessicaNeural", "Blessica · Filipino", "fil-PH", "fil", "female", "edge"),
    Voice("fil-PH-AngeloNeural", "Angelo · Filipino", "fil-PH", "fil", "male", "edge"),
    Voice("th-TH-PremwadeeNeural", "Premwadee · ไทย", "th-TH", "th", "female", "edge"),
    Voice("vi-VN-HoaiMyNeural", "HoaiMy · Tiếng Việt", "vi-VN", "vi", "female", "edge"),
    Voice("hi-IN-SwaraNeural", "Swara · हिन्दी", "hi-IN", "hi", "female", "edge"),
    Voice("ta-IN-PallaviNeural", "Pallavi · தமிழ்", "ta-IN", "ta", "female", "edge"),
    # East Asia
    Voice("ja-JP-NanamiNeural", "Nanami · 日本語", "ja-JP", "ja", "female", "edge"),
    Voice("ja-JP-KeitaNeural", "Keita · 日本語", "ja-JP", "ja", "male", "edge"),
    Voice("ko-KR-SunHiNeural", "SunHi · 한국어", "ko-KR", "ko", "female", "edge"),
    Voice("ko-KR-InJoonNeural", "InJoon · 한국어", "ko-KR", "ko", "male", "edge"),
    Voice("zh-CN-XiaoxiaoNeural", "Xiaoxiao · 中文", "zh-CN", "zh", "female", "edge"),
    Voice("zh-CN-YunxiNeural", "Yunxi · 中文", "zh-CN", "zh", "male", "edge"),
    Voice("zh-TW-HsiaoChenNeural", "HsiaoChen · 國語", "zh-TW", "zh", "female", "edge"),
    # Europe and beyond
    Voice("es-ES-ElviraNeural", "Elvira · Español", "es-ES", "es", "female", "edge"),
    Voice("es-MX-DaliaNeural", "Dalia · Español (MX)", "es-MX", "es", "female", "edge"),
    Voice("fr-FR-DeniseNeural", "Denise · Français", "fr-FR", "fr", "female", "edge"),
    Voice("fr-FR-HenriNeural", "Henri · Français", "fr-FR", "fr", "male", "edge"),
    Voice("de-DE-KatjaNeural", "Katja · Deutsch", "de-DE", "de", "female", "edge"),
    Voice("de-DE-ConradNeural", "Conrad · Deutsch", "de-DE", "de", "male", "edge"),
    Voice("it-IT-ElsaNeural", "Elsa · Italiano", "it-IT", "it", "female", "edge"),
    Voice("pt-BR-FranciscaNeural", "Francisca · Português (BR)", "pt-BR", "pt", "female", "edge"),
    Voice("pt-PT-RaquelNeural", "Raquel · Português (PT)", "pt-PT", "pt", "female", "edge"),
    Voice("nl-NL-FennaNeural", "Fenna · Nederlands", "nl-NL", "nl", "female", "edge"),
    Voice("sv-SE-SofieNeural", "Sofie · Svenska", "sv-SE", "sv", "female", "edge"),
    Voice("da-DK-ChristelNeural", "Christel · Dansk", "da-DK", "da", "female", "edge"),
    Voice("nb-NO-PernilleNeural", "Pernille · Norsk", "nb-NO", "no", "female", "edge"),
    Voice("fi-FI-NooraNeural", "Noora · Suomi", "fi-FI", "fi", "female", "edge"),
    Voice("pl-PL-ZofiaNeural", "Zofia · Polski", "pl-PL", "pl", "female", "edge"),
    Voice("cs-CZ-VlastaNeural", "Vlasta · Čeština", "cs-CZ", "cs", "female", "edge"),
    Voice("tr-TR-EmelNeural", "Emel · Türkçe", "tr-TR", "tr", "female", "edge"),
    Voice("ru-RU-SvetlanaNeural", "Svetlana · Русский", "ru-RU", "ru", "female", "edge"),
    Voice("uk-UA-PolinaNeural", "Polina · Українська", "uk-UA", "uk", "female", "edge"),
    Voice("ar-SA-ZariyahNeural", "Zariyah · العربية", "ar-SA", "ar", "female", "edge"),
    Voice("he-IL-HilaNeural", "Hila · עברית", "he-IL", "he", "female", "edge"),
    Voice("el-GR-AthinaNeural", "Athina · Ελληνικά", "el-GR", "el", "female", "edge"),
    Voice("ro-RO-AlinaNeural", "Alina · Română", "ro-RO", "ro", "female", "edge"),
    Voice("hu-HU-NoemiNeural", "Noemi · Magyar", "hu-HU", "hu", "female", "edge"),
)

# The community EAS Tools voices, kept because [VT] James is the broadcast voice
# the project started with (and it reads SAME headers the way EAS does).
EAS_VOICES: tuple[Voice, ...] = (
    Voice("james", "[VT] James · EAS Tools", "en-US", "en", "male", "eas"),
    Voice("kate", "[VT] Kate · EAS Tools", "en-US", "en", "female", "eas"),
    Voice("paul", "[VT] Paul · EAS Tools", "en-US", "en", "male", "eas"),
    Voice("julie", "[VT] Julie · EAS Tools", "en-US", "en", "female", "eas"),
)

# Google Translate voices exist as fallbacks; they are also what a static host
# (no server proxy) can still play, so they keep their old ids.
GOOGLE_VOICES: tuple[Voice, ...] = (
    Voice("id", "Google · Indonesia", "id", "id", "female", "google"),
    Voice("en-US", "Google · English (US)", "en-US", "en", "female", "google"),
    Voice("en-GB", "Google · English (UK)", "en-GB", "en", "female", "google"),
)

VOICES: tuple[Voice, ...] = EDGE_VOICES + EAS_VOICES + GOOGLE_VOICES
VOICE_INDEX: dict[str, Voice] = {voice.id: voice for voice in VOICES}

# Old saved settings still name these ids.
VOICE_ALIASES = {
    "": "off",
    "off": "off",
    "none": "off",
    "indonesian": "id",
    "english": "en-US",
}


def voice_ids() -> list[str]:
    return [voice.id for voice in VOICES]


def resolve_voice(voice: Any) -> Voice | None:
    key = str(voice or "").strip()
    key = VOICE_ALIASES.get(key, key)
    return VOICE_INDEX.get(key)


def _google_language(locale: str) -> str:
    """The `tl` code Google expects for a BCP-47 tag."""
    tag = str(locale or "").replace("_", "-")
    if tag in {"zh-TW", "zh-HK"}:
        return "zh-TW"
    base = tag.split("-")[0].lower()
    return base or "en"


_HTML_TAG = re.compile(r"<[^>]*>")


def clean_speech_text(text: Any) -> str:
    cleaned = _HTML_TAG.sub(" ", str(text or ""))
    cleaned = re.sub(r"[<>]", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned)
    return cleaned.strip()


def split_for_google(text: str, limit: int = GOOGLE_CHUNK) -> list[str]:
    """`translate_tts` renders ~200 characters, so cut on a word boundary."""
    spoken = clean_speech_text(text)
    if not spoken:
        return []
    chunks: list[str] = []
    current = ""
    for word in spoken.split(" "):
        candidate = f"{current} {word}".strip()
        if len(candidate) <= limit:
            current = candidate
            continue
        if current:
            chunks.append(current)
        while len(word) > limit:  # a single absurdly long token
            chunks.append(word[:limit])
            word = word[limit:]
        current = word
    if current:
        chunks.append(current)
    return chunks


class GoogleTtsClient:
    """The fallback: Google Translate's public speech endpoint."""

    def __init__(
        self,
        timeout: float = 20.0,
        opener: Callable[..., Any] | None = None,
        clock: Callable[[], float] = time.monotonic,
        cache_ttl: float = 8 * 3600.0,
    ) -> None:
        self.timeout = timeout
        self._opener = opener or urllib.request.build_opener()
        self._clock = clock
        self.cache_ttl = cache_ttl
        self._cache: dict[str, tuple[float, bytes]] = {}

    def _get(self, url: str) -> bytes:
        request = urllib.request.Request(url, headers={"User-Agent": USER_AGENT, "Accept": "audio/*"})
        opener = self._opener
        try:
            if callable(getattr(opener, "open", None)):
                response = opener.open(request, timeout=self.timeout)
            else:
                response = opener(request, timeout=self.timeout)
            with response:
                return response.read()
        except urllib.error.HTTPError as exc:
            raise UpstreamError(f"google tts status {exc.code}") from exc
        except (urllib.error.URLError, TimeoutError, OSError) as exc:
            raise UpstreamError(f"google tts unreachable: {exc}") from exc

    def synthesize(self, text: Any, language: str = "en") -> tuple[bytes, str]:
        chunks = split_for_google(text)
        if not chunks:
            raise ValidationError("text is required")
        key = f"{language}|{chr(31).join(chunks)}"
        found = self._cache.get(key)
        if found and self._clock() - found[0] <= self.cache_ttl:
            return found[1], "audio/mpeg"

        audio = bytearray()
        for chunk in chunks:
            query = urllib.parse.urlencode(
                {"ie": "UTF-8", "client": "tw-ob", "tl": language, "q": chunk}
            )
            part = self._get(f"{GOOGLE_TTS_URL}?{query}")
            if not part:
                raise UpstreamError("google tts returned no audio")
            audio += part
        if not audio:
            raise UpstreamError("google tts returned no audio")
        result = bytes(audio)
        if len(self._cache) > 200:
            self._cache.pop(next(iter(self._cache)))
        self._cache[key] = (self._clock(), result)
        return result, "audio/mpeg"


class TtsService:
    """Resolve a voice id, render speech, and fall back in the same language."""

    def __init__(
        self,
        edge: EdgeTtsClient | None = None,
        eas: EasTtsClient | None = None,
        google: GoogleTtsClient | None = None,
    ) -> None:
        self.edge = edge or EdgeTtsClient()
        self.eas = eas or EasTtsClient()
        self.google = google or GoogleTtsClient()

    # -- catalogue -------------------------------------------------------- #

    @staticmethod
    def voices() -> list[dict[str, Any]]:
        return [voice.as_dict() for voice in VOICES]

    @classmethod
    def catalog(cls) -> dict[str, Any]:
        return {
            "voices": cls.voices(),
            "providers": {
                "edge": "Microsoft Edge neural voices (free, no key)",
                "eas": "EAS Tools / VoiceText community service",
                "google": "Google Translate speech (fallback)",
            },
        }

    # -- synthesis -------------------------------------------------------- #

    @staticmethod
    def fallback_chain(voice: Voice) -> list[tuple[str, str]]:
        """(provider, argument) attempts, best first."""
        chain: list[tuple[str, str]] = [(voice.provider, voice.id)]
        google_language = _google_language(voice.locale)
        if voice.provider != "google":
            chain.append(("google", google_language))
        return chain

    def synthesize(self, text: Any, voice: Any = "id-ID-GadisNeural") -> tuple[bytes, str]:
        spoken = clean_speech_text(text)
        if not spoken:
            raise ValidationError("text is required")
        if len(spoken) > TTS_MAX_CHARS:
            raise ValidationError(f"text must be at most {TTS_MAX_CHARS} characters")

        chosen = resolve_voice(voice)
        if chosen is None:
            raise ValidationError("unsupported voice")
        if chosen.id == "off":
            raise ValidationError("narration is off")

        errors: list[str] = []
        for provider, argument in self.fallback_chain(chosen):
            try:
                if provider == "edge":
                    return self.edge.synthesize(spoken, argument)
                if provider == "eas":
                    return self.eas.synthesize(spoken, argument)
                return self.google.synthesize(spoken, argument)
            except ValidationError:
                raise
            except (UpstreamError, EdgeTtsError) as exc:
                errors.append(f"{provider}: {exc}")
                continue

        raise UpstreamError("; ".join(errors) or "no tts provider answered")
