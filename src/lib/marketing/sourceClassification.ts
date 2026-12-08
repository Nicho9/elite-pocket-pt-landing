const AI_HOSTS: Record<string, string> = {
  "chatgpt.com": "chatgpt",
  "chat.openai.com": "chatgpt",
  "claude.ai": "claude",
  "gemini.google.com": "gemini",
  "perplexity.ai": "perplexity",
  "copilot.microsoft.com": "copilot",
};

const SOCIAL_HOSTS: Record<string, string> = {
  "instagram.com": "instagram",
  "facebook.com": "facebook",
  "tiktok.com": "tiktok",
  "linkedin.com": "linkedin",
  "youtube.com": "youtube",
  "youtu.be": "youtube",
  "threads.net": "threads",
};

const SEARCH_HOSTS: Record<string, string> = {
  "google.com": "google",
  "bing.com": "bing",
  "duckduckgo.com": "duckduckgo",
};

export function classifyReferrer(referrer: string) {
  const unknown = {
    channel: "unknown",
    source: "unknown",
    evidence: "unknown",
  };

  if (!referrer || referrer.length > 2048) return unknown;

  try {
    const url = new URL(referrer);

    if (!["http:", "https:"].includes(url.protocol)) {
      return unknown;
    }

    const host = url.hostname.toLowerCase();

    function match(sources: Record<string, string>) {
      return Object.entries(sources).find(([domain]) =>
        host === domain || host.endsWith("." + domain)
      )?.[1];
    }

    const ai = match(AI_HOSTS);
    if (ai) return {
      channel: "ai_discovery",
      source: ai,
      evidence: "observed_referrer",
    };

    const social = match(SOCIAL_HOSTS);
    if (social) return {
      channel: "organic_social",
      source: social,
      evidence: "observed_referrer",
    };

    const search = match(SEARCH_HOSTS);
    if (search) return {
      channel: "organic_search",
      source: search,
      evidence: "observed_referrer",
    };

    return unknown;
  } catch {
    return unknown;
  }
}
