export type SpamPitchCategory =
  | 'seo_backlinks'
  | 'web_bugs_redesign'
  | 'lead_gen_lists'
  | 'social_ppc_ads'
  | 'white_label_dev'
  | 'ai_saas_tools'
  | 'scam_phishing'
  | 'other_b2b';

export interface ClassifiedSpamPitch {
  category: SpamPitchCategory;
  tags: string[];
  isFreemail: boolean;
  senderDomain: string;
  inferredCompany: string;
  buyerFitScore: number;
  recommendedOffer: string;
  initialStatus: 'qualified_buyer' | 'captured' | 'ignored_scam';
  draftSubject: string;
  draftBody: string;
}

const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'yahoo.com',
  'hotmail.com',
  'outlook.com',
  'live.com',
  'msn.com',
  'aol.com',
  'icloud.com',
  'proton.me',
  'protonmail.com',
  'zoho.com',
  'yandex.com',
  'yandex.ru',
  'mail.ru',
  'bk.ru',
  'inbox.ru',
  'list.ru',
  'mail.com',
  'gmx.com',
  'gmx.net',
  'fastmail.com',
  'pm.me',
  'tutanota.com',
]);

export function classifyLeadEmailKind(emailRaw: string): '' | 'role_desk' | 'named_corp' | 'freemail' {
  const em = String(emailRaw || '').trim().toLowerCase();
  if (!em || !em.includes('@')) return '';
  const [local, dom] = em.split('@');
  if (!local || !dom) return '';
  if (FREEMAIL_DOMAINS.has(dom)) return 'freemail';
  const rolePrefixes = new Set([
    'info',
    'contact',
    'office',
    'sales',
    'hello',
    'service',
    'services',
    'support',
    'admin',
    'appointments',
    'team',
    'inquiries',
    'inquiry',
    'frontdesk',
    'reception',
    'care',
    'help',
    'estimates',
    'quotes',
  ]);
  if (rolePrefixes.has(local)) return 'role_desk';
  return 'named_corp';
}

export const BDG_LEAD_PACK_PAYMENT_LINKS = {
  square: 'https://square.link/u/KWEjeCnv',
  paypal: '',
  zelleTag: 'BootstrapDigital',
  specialPriceUsd: 10,
  specialLeadCount: 30,
};

export function buildLeadPackPaymentLines(paypalUrl = BDG_LEAD_PACK_PAYMENT_LINKS.paypal): string[] {
  const lines = [
    `1-Click Checkout ($10 for 30 pre-audited SMB leads — instant CSV emailed after payment):`,
    `- Card / Apple Pay / Google Pay / Cash App: ${BDG_LEAD_PACK_PAYMENT_LINKS.square}`,
  ];
  if (paypalUrl && paypalUrl.trim()) {
    lines.push(`- PayPal / Venmo: ${paypalUrl.trim()}`);
  }
  lines.push(`- Zelle: Send $10 to tag "${BDG_LEAD_PACK_PAYMENT_LINKS.zelleTag}" (include your email in the memo for instant CSV delivery)`);
  return lines;
}

export function classifyInboundSpamPitch(opts: {
  senderEmail: string;
  senderName?: string;
  subject?: string;
  bodyText?: string;
}): ClassifiedSpamPitch {
  const email = String(opts.senderEmail || '').trim().toLowerCase();
  const senderDomain = (email.split('@')[1] || '').replace(/^www\./, '');
  const isFreemail = FREEMAIL_DOMAINS.has(senderDomain);
  const name = String(opts.senderName || '').trim();
  const subj = String(opts.subject || '').trim();
  const body = String(opts.bodyText || '').trim();
  const combined = `${subj}\n${body}`.toLowerCase();

  const tags: string[] = [];

  // 1. Detect domain-slamming / phishing / quarantine / lottery / crypto scams first -> never pitch
  const spoofedPhishingDomains = new Set([
    'messaging.microsoft.com',
    'microsoft.com',
    'office.com',
    'apple.com',
    'docusign.net',
    'docusign.com',
  ]);
  const scamRx =
    /\b(domain\s+(expiration|suspension|termination)\s+notice|final\s+notice.*domain|wire\s+transfer|inheritance|lottery|crypto\s+recovery|account\s+suspended|verify\s+your\s+mailbox|mailbox\s+is\s+(almost\s+)?full|messages?\s+in\s+quarantine|email\s+quarantine|microsoft\s+365\s+security|storage\s+quota\s+exceeded|password\s+expir(es|ing)|w-?9\s+request|gift\s+card|new\s+voicemail\s+from)\b/i;
  if (spoofedPhishingDomains.has(senderDomain) || scamRx.test(combined)) {
    return {
      category: 'scam_phishing',
      tags: ['scam-or-phishing'],
      isFreemail,
      senderDomain,
      inferredCompany: isFreemail ? '' : senderDomain,
      buyerFitScore: 0,
      recommendedOffer: 'Do Not Pitch (Scam / Phishing)',
      initialStatus: 'ignored_scam',
      draftSubject: '',
      draftBody: '',
    };
  }

  // 2. Tag specific service signals
  if (/\b(seo|first\s+page\s+of\s+google|google\s+ranking|organic\s+traffic|backlink|guest\s+post|da\s*\d+|dr\s*\d+|search\s+engine|keyword\s+ranking|local\s+seo|gbp|google\s+business\s+profile)\b/i.test(combined)) {
    tags.push('seo');
  }
  if (/\b(guest\s+post|link\s+insertion|backlink|high\s+da|sponsored\s+post)\b/i.test(combined)) {
    tags.push('backlinks');
  }
  if (/\b(bug|error|broken\s+link|mobile[\s-]+friendly|page\s*speed|slow\s+loading|ssl|redesign|wordpress|web\s+design|web\s+development|website\s+issue|audit\s+of\s+your\s+(site|website))\b/i.test(combined)) {
    tags.push('website-bugs');
  }
  if (/\b(white[\s-]*label|agency\s+partner|overflow|outsource|offshore|dedicated\s+developer|subcontract)\b/i.test(combined)) {
    tags.push('white-label');
  }
  if (/\b(b2b\s+leads|lead\s+generation|email\s+list|contact\s+list|decision\s+makers|appointment\s+setting|cold\s+email|prospect\s+list|attendees\s+list|users\s+list)\b/i.test(combined)) {
    tags.push('lead-gen');
  }
  if (/\b(google\s+ads|ppc|facebook\s+ads|meta\s+ads|social\s+media|instagram|tiktok|branding|video\s+editing)\b/i.test(combined)) {
    tags.push('social-ppc');
  }
  if (/\b(ai\s+agent|chatbot|automation|saas|crm|voice\s+ai)\b/i.test(combined)) {
    tags.push('ai-saas');
  }

  let category: SpamPitchCategory = 'other_b2b';
  if (tags.includes('white-label') && (tags.includes('website-bugs') || !tags.includes('seo'))) {
    category = 'white_label_dev';
  } else if (tags.includes('website-bugs') && !tags.includes('backlinks')) {
    category = 'web_bugs_redesign';
  } else if (tags.includes('seo') || tags.includes('backlinks')) {
    category = 'seo_backlinks';
  } else if (tags.includes('lead-gen')) {
    category = 'lead_gen_lists';
  } else if (tags.includes('social-ppc')) {
    category = 'social_ppc_ads';
  } else if (tags.includes('ai-saas')) {
    category = 'ai_saas_tools';
  }

  // 3. Score buyer quality (0-100)
  let score = 42;
  if (!isFreemail && senderDomain) score += 22; // Real agency domain = higher ability to pay
  if (category === 'seo_backlinks' || category === 'web_bugs_redesign') score += 20;
  else if (category === 'white_label_dev' || category === 'social_ppc_ads' || category === 'lead_gen_lists') score += 16;
  if (tags.length >= 2) score += 8;
  if (/\b(agency|digital|media|marketing|solutions|tech|web|labs|studio)\b/i.test(`${name} ${senderDomain}`)) score += 8;
  score = Math.min(98, score);

  const inferredCompany = !isFreemail && senderDomain
    ? senderDomain.split('.')[0].replace(/[-_]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : '';

  const offerMap: Record<SpamPitchCategory, { offer: string; pitchAngle: string; sampleDesc: string }> = {
    seo_backlinks: {
      offer: 'End-of-2026 Special: 30 Pre-Audited SMB Leads for $10 (1-Click Square/Zelle, or Free 5-Pack Test)',
      pitchAngle: 'SEO & search-visibility services',
      sampleDesc: 'verified US & California SMB websites (HVAC, dental, plumbing, roofing, legal) pre-audited with slow TTFB, outdated content, and MX-verified business desk contacts',
    },
    web_bugs_redesign: {
      offer: 'End-of-2026 Special: 30 Pre-Audited SMB Bug Leads for $10 (1-Click Square/Zelle, or Free 5-Pack Test)',
      pitchAngle: 'website fixes & redesigns',
      sampleDesc: 'pre-audited SMB websites with timestamped proof of broken links, missing mobile viewports, slow TTFB (>2.5s), or HTTP/SSL issues outside our own client intake queue',
    },
    white_label_dev: {
      offer: 'End-of-2026 Special: 30 Overflow SMB Audit Leads for $10 (1-Click Square/Zelle, or Free 5-Pack Test)',
      pitchAngle: 'white-label web & digital agency work',
      sampleDesc: 'verified SMB technical-audit overflow leads (sites with confirmed bugs & MX-verified business desk contacts) plus consideration for our white-label overflow roster',
    },
    social_ppc_ads: {
      offer: 'End-of-2026 Special: 30 Verified Local SMB Leads for $10 (1-Click Square/Zelle, or Free 5-Pack Test)',
      pitchAngle: 'paid ads, branding & social growth',
      sampleDesc: 'active, MX-verified local SMBs (dentists, med-spas, HVAC, contractors, chiropractors) whose websites are live and ready for PPC/social growth campaigns',
    },
    lead_gen_lists: {
      offer: 'End-of-2026 Special: 30 Audited SMB Signal Leads for $10 (1-Click Square/Zelle, or Free 5-Pack Test)',
      pitchAngle: 'B2B lead generation & prospect data',
      sampleDesc: 'freshly crawled & live-audited SMB company domains with verified technical stack signals (SSL, TTFB latency, mobile readiness, MX validation) and public business desk emails',
    },
    ai_saas_tools: {
      offer: 'End-of-2026 Special: 30 Tech-Ready SMB Leads for $10 (1-Click Square/Zelle, or Free 5-Pack Test)',
      pitchAngle: 'AI & SMB software solutions',
      sampleDesc: 'verified high-ticket SMBs (medical, legal, home-service contractors) with active web presence and MX-verified business desk contacts',
    },
    scam_phishing: {
      offer: 'None',
      pitchAngle: '',
      sampleDesc: '',
    },
    other_b2b: {
      offer: 'End-of-2026 Special: 30 Audited US SMB Leads for $10 (1-Click Square/Zelle, or Free 5-Pack Test)',
      pitchAngle: 'B2B growth services',
      sampleDesc: 'live-audited US small businesses (contractors, clinics, professional firms) with verified website telemetry and MX-validated public business contacts',
    },
  };

  const meta = offerMap[category];
  const greetName = name && !name.includes('@') ? name.split(/\s+/)[0] : 'there';
  const cleanSubj = subj ? subj.replace(/^(re|fwd):\s*/i, '').slice(0, 90) : 'Your outreach to Bootstrap Digital Group';
  const draftSubject = `Re: ${cleanSubj} — 87% off: 30 verified SMB bug leads for $10 (ends Dec 31)`;
  const draftBody = [
    `Hi ${greetName},`,
    '',
    `Thanks for reaching out! Bootstrap Digital Group handles web engineering, cloud, SSL, and AI automation in-house here in Silicon Valley, so we don't need outside ${meta.pitchAngle} for our own site.`,
    '',
    `That said — since your team is actively pitching SMBs right now, we're clearing out our Q4 overflow audit queue before Jan 1:`,
    '',
    `Why these aren't generic scraped lists (100% live-verified & high-value):`,
    `- Live-audited US & California SMBs (${meta.sampleDesc}) with timestamped proof of active website issues — so your outreach opens with an undeniable reason to reply`,
    `- MX-verified business-desk emails checked live via DNS (no dead domains, no junk personal emails)`,
    `- High-ticket local verticals (contractors, dental/medical, legal, home services) that actually buy web, SEO, and growth services`,
    '',
    `END-OF-2026 FLASH SPECIAL — 87% OFF (Ends Dec 31 at Midnight PT):`,
    `Grab 30 confirmed, pre-audited SMB leads for $10 flat ($0.33/lead — normally $75 at our $2.50/lead rate, $125 for 50). Price resets Jan 1.`,
    '',
    ...buildLeadPackPaymentLines(),
    '',
    `Want to verify the quality before spending $10? Reply "5" and I'll send a free 5-company sample pack right away — no strings attached.`,
    '',
    `Best,`,
    `Chris Thompson`,
    `Bootstrap Digital Group | San Jose, CA`,
    `https://bootstrapdigitalgroup.com`,
  ].join('\n');

  const initialStatus: 'qualified_buyer' | 'captured' =
    category === 'other_b2b' && score < 55 ? 'captured' : 'qualified_buyer';

  return {
    category,
    tags: tags.length > 0 ? tags : ['b2b-cold-pitch'],
    isFreemail,
    senderDomain,
    inferredCompany,
    buyerFitScore: score,
    recommendedOffer: meta.offer,
    initialStatus,
    draftSubject,
    draftBody,
  };
}

export function maskSampleValue(val: string, kind: 'domain' | 'email' | 'company'): string {
  const s = String(val || '').trim();
  if (!s) return '';
  if (kind === 'email' && s.includes('@')) {
    const [loc, dom] = s.split('@');
    return `${loc}@${maskSampleValue(dom, 'domain')}`;
  }
  if (kind === 'domain') {
    const dot = s.indexOf('.');
    if (dot <= 2) return `***${s.slice(Math.max(0, dot))}`;
    return `${s.slice(0, 2)}***${s.slice(dot - 1)}`;
  }
  if (s.length <= 4) return `${s[0] || ''}***`;
  return `${s.slice(0, 3)}*** ${s.split(/\s+/).slice(-1)[0] || ''}`.trim();
}
