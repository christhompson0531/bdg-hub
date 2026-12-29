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
      offer: 'Verified Local SMB SEO & Technical-Gap Feed ($50 intro / $125 std 50-SMB Pack, or $149/mo)',
      pitchAngle: 'SEO & search-visibility services',
      sampleDesc: '50 verified California & US SMB websites (HVAC, dental, plumbing, roofing, legal) pre-audited with slow TTFB, outdated content, and verified MX business desk contacts',
    },
    web_bugs_redesign: {
      offer: 'Pre-Audited SMB Website Bug Reports — Overflow Feed ($50 intro / $125 std 50-SMB Pack, or $149/mo)',
      pitchAngle: 'website fixes & redesigns',
      sampleDesc: '40 pre-audited SMB websites with timestamped proof of broken links, missing mobile viewports, slow TTFB (>2.5s), or HTTP/SSL issues that fall outside our own client intake queue',
    },
    white_label_dev: {
      offer: 'Overflow SMB Lead Feed + Approved Partner Subcontract Roster ($50 intro / $125 std 50-SMB Pack, or $149/mo)',
      pitchAngle: 'white-label web & digital agency work',
      sampleDesc: 'verified SMB technical-audit overflow leads (sites with confirmed bugs & MX-verified business contacts) plus consideration for our white-label overflow roster',
    },
    social_ppc_ads: {
      offer: 'Verified Brick-and-Mortar Local SMB Pack ($50 intro / $125 std 50-SMB Pack, or $149/mo)',
      pitchAngle: 'paid ads, branding & social growth',
      sampleDesc: '60 active, MX-verified local SMBs (dentists, med-spas, HVAC, contractors, chiropractors) whose websites are live and ready for PPC/social growth campaigns',
    },
    lead_gen_lists: {
      offer: 'Freshly Audited SMB Technical-Signal Data Feed ($50 intro / $125 std 50-SMB Pack, or $149/mo)',
      pitchAngle: 'B2B lead generation & prospect data',
      sampleDesc: 'freshly crawled & live-audited SMB company domains with verified technical stack signals (SSL, TTFB latency, mobile readiness, MX validation) and public business desk emails',
    },
    ai_saas_tools: {
      offer: 'Tech-Ready Local SMB Decision-Desk Pack ($50 intro / $125 std 50-SMB Pack, or $149/mo)',
      pitchAngle: 'AI & SMB software solutions',
      sampleDesc: '50 verified high-ticket SMBs (medical, legal, home-service contractors) with active web presence and verified business desk contacts',
    },
    scam_phishing: {
      offer: 'None',
      pitchAngle: '',
      sampleDesc: '',
    },
    other_b2b: {
      offer: 'Verified US SMB Business-Desk & Website Audit Pack ($50 intro / $125 std 50-SMB Pack, or $149/mo)',
      pitchAngle: 'B2B growth services',
      sampleDesc: '50 live-audited US small businesses (contractors, clinics, professional firms) with verified website telemetry and MX-validated public business contacts',
    },
  };

  const meta = offerMap[category];
  const greetName = name && !name.includes('@') ? name.split(/\s+/)[0] : 'there';
  const cleanSubj = subj ? subj.replace(/^(re|fwd):\s*/i, '').slice(0, 90) : 'Your outreach to Bootstrap Digital Group';
  const draftSubject = `Re: ${cleanSubj} — want our overflow SMB leads instead?`;
  const draftBody = [
    `Hi ${greetName},`,
    '',
    `Thanks for reaching out! Bootstrap Digital Group handles web engineering, cloud, SSL, and AI automation in-house here in Silicon Valley, so we don't need outside ${meta.pitchAngle} for our own site.`,
    '',
    `That said — since you're actively prospecting for new SMB clients: our automated auditor scans 1,500+ US & California SMB websites every month and packages ${meta.sampleDesc}.`,
    '',
    `Right now we're running an intro special: 50 pre-audited US/California SMBs (with verified website issues + MX-checked emails) for $50 one-time ($1/lead, normally $125), or $149/mo for a fresh monthly feed.`,
    '',
    `Reply "send sample" and I'll shoot over a free 5-company sample pack right away so your team can verify the audit quality first.`,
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
