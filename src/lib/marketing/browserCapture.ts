import { landingQuery } from "./landing";
import { classifyReferrer } from "./sourceClassification";

const UUID =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AcquisitionCandidate = {
  advertising?: {
    campaignId?: string;
    adsetId?: string;
    adId?: string;
    fbclid?: string;
    gclid?: string;
    msclkid?: string;
    ttclid?: string;
  };
  eventKey: string;
  landingPath: string;
  linkCode?: string;
  referrer?: string;
  utm?: {
    source: string;
    medium: string;
    campaign?: string;
    content?: string;
    term?: string;
  };

};

export function readAcquisitionCandidate():
  AcquisitionCandidate | null {
  const url = new URL(window.location.href);
  const params = landingQuery(url);
  const campaign = params.get("eppt_campaign");

  function identifier(name: string): string | undefined {
    const values = params.getAll(name);
    if (values.length !== 1) return undefined;
    return /^[a-zA-Z0-9_-]{1,200}$/.test(values[0])
      ? values[0]
      : undefined;
  }

  const advertising = {
    campaignId: identifier("campaign_id"),
    adsetId: identifier("adset_id"),
    adId: identifier("ad_id"),
    fbclid: identifier("fbclid"),
    gclid: identifier("gclid"),
    msclkid: identifier("msclkid"),
    ttclid: identifier("ttclid")
  };

  if (campaign && UUID.test(campaign)) {
    return {
      eventKey: crypto.randomUUID(),
      advertising,
      landingPath: url.pathname,
      linkCode: campaign,
    };
  }


  function readParameter(name: string): string | undefined {
    const values = params.getAll(name);
    if (values.length !== 1) return undefined;

    const value = values[0];

    return /^[a-zA-Z0-9_-]{1,100}$/.test(value)
      ? value
      : undefined;
  }

  const utmSource = readParameter("utm_source");
  const utmMedium = readParameter("utm_medium");

  if (utmSource && utmMedium) {
    return {
      eventKey: crypto.randomUUID(),
      advertising,
      landingPath: url.pathname,
      utm: {
        source: utmSource,
        medium: utmMedium,
        campaign: readParameter("utm_campaign"),
        content: readParameter("utm_content"),
        term: readParameter("utm_term"),
      },
    };
  }

  const source = classifyReferrer(document.referrer);

  if (source.channel === "unknown") {
    return {
      eventKey: crypto.randomUUID(),
      advertising,
      landingPath: url.pathname,
      referrer: document.referrer ? "unknown" : "direct",
    };
  }

  const referrer = new URL(document.referrer);

  return {
    eventKey: crypto.randomUUID(),
      advertising,
    landingPath: url.pathname,
    referrer: referrer.origin,
  };
}
