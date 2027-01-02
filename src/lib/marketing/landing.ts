// Only public campaign parameters may cross an internal redirect.
// Reject duplicates (including conflicting query / pricing fragment values).
const fields = [
  "eppt_campaign", "campaign_id", "adset_id", "ad_id",
  "fbclid", "gclid", "msclkid", "ttclid",
  "utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term",
];

export function campaignQuery(input: URLSearchParams | Record<string, string | string[] | undefined>) {
  const output = new URLSearchParams();
  for (const name of fields) {
    const value = input instanceof URLSearchParams
      ? (input.getAll(name).length === 1 ? input.get(name) : null)
      : input[name];
    if (typeof value === "string" && /^[a-zA-Z0-9_-]{1,200}$/.test(value)
        && (!name.startsWith("utm_") || value.length <= 100)) output.set(name, value);
  }
  return output;
}

export function pricingEntry(url: URL) {
  return url.pathname === "/" && /^#pricing(?:[?&]|$)/.test(url.hash);
}

export function landingQuery(url: URL) {
  const params = new URLSearchParams(url.search);
  if (pricingEntry(url)) {
    const extra = new URLSearchParams(url.hash.slice("#pricing?".length));
    extra.forEach((value, name) => params.append(name, value));
  }
  return campaignQuery(params);
}

export function forwardCampaign(path: string, input: Parameters<typeof campaignQuery>[0]) {
  const query = campaignQuery(input).toString();
  return query ? path + "?" + query : path;
}
