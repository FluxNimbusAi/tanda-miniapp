// VP Guru of Users (New & Retention) — Dual-Door Welcome & Personal Lifecycle Concierge.
// Pure, SSR-safe helpers unifying TandaBill (Chain-480 non-custodial splits) and
// TandaHBS Trust (6-chain behavioral standing) across invited arrivals, active circles,
// payouts/72h self-rescue, repeaters, and closed-loop co-builders.
import {
  SHIPPED_CE_LOOPS,
  VALID_CE_LOCALES,
  type CeFrictionTopic,
  type CeLocale,
  type CePersona,
  type CeReaction,
  type ShippedCeLoop,
} from "@/lib/ceKaizenAirlock";
import { BILL_CTX_KEY, CONTACT_MEM_KEY } from "@/lib/billContextMemory";
import { passWho, WORLD_APP_ID_RE } from "@/lib/inviteLink";
import { PORTAL_APP_ID } from "@/lib/portalAnchors";
import { shareHost } from "@/lib/shareCanonical";

export const CONCIERGE_STORAGE_KEY = "tandabill.concierge.v1";
export const KAIZEN_RECEIPTS_KEY = "tandabill.kaizen.receipts.v1";
const MAX_SAVED_RECEIPTS = 10;

export const VALID_DOORS = ["tandabill", "trust", "both"] as const;
export type WelcomeDoor = (typeof VALID_DOORS)[number];

export const LIFECYCLE_STAGES = [
  "invited_arrival",
  "explored_sandbox",
  "active_circle",
  "claim_or_rescue_ready",
  "trusted_repeater",
  "co_builder_advocate",
] as const;
export type UserLifecycleStage = (typeof LIFECYCLE_STAGES)[number];

export interface ConciergeMemory {
  preferredDoor: WelcomeDoor;
  locale: CeLocale;
  invitedBy: string | null;
  exploredSandbox: boolean;
  checkedPeer: boolean;
  firstSeenIso: string;
  updatedAtIso: string;
}

export interface SavedConciergeReceipt {
  receiptId: string;
  reaction: CeReaction;
  persona: CePersona;
  frictionTopic?: CeFrictionTopic | null;
  createdAtIso: string;
  eligibility: string;
}

export interface WelcomeRouteParams {
  door: WelcomeDoor;
  who: string | null;
  lang: CeLocale;
}

export interface DualDoorInviteLinks {
  canonicalWelcomeUrl: string;
  worldAppUniversalUrl: string;
  trustBureauUrl: string;
  shareTitle: string;
  shareText: string;
}

export interface ConciergeStageInput {
  signedIn: boolean;
  locale?: CeLocale;
  preferredDoor?: WelcomeDoor;
  invitedBy?: string | null;
  exploredSandbox?: boolean;
  openBillsCount?: number;
  claimOrRescueCount?: number;
  settledBillsCount?: number;
  savedReceipts?: SavedConciergeReceipt[];
}

export interface ConciergeLifecyclePlan {
  stage: UserLifecycleStage;
  stageNumber: number;
  stageLabel: string;
  headline: string;
  summary: string;
  primaryCtaLabel: string;
  primaryCtaHref: string;
  secondaryCtaLabel: string;
  secondaryCtaHref: string;
  matchedShippedLoops: ShippedCeLoop[];
}

export interface ConciergeMemorySummary {
  hasConciergeProfile: boolean;
  savedReceiptsCount: number;
  billContextsCount: number;
  contactsCount: number;
  totalLocalItems: number;
}

const VALID_LOCALE_SET = new Set<string>(VALID_CE_LOCALES);

export function normalizeWelcomeDoor(raw: unknown): WelcomeDoor {
  if (typeof raw !== "string") return "both";
  const v = raw.trim().toLowerCase();
  if (v === "tandabill" || v === "trust" || v === "both") return v;
  return "both";
}

export function normalizeConciergeLocale(raw: unknown): CeLocale {
  if (typeof raw !== "string") return "en";
  const v = raw.trim().toLowerCase().split("-")[0] ?? "";
  return VALID_LOCALE_SET.has(v) ? (v as CeLocale) : "en";
}

export function parseWelcomeParams(sp: {
  [k: string]: string | string[] | undefined;
}): WelcomeRouteParams {
  const rawDoor = Array.isArray(sp.door) ? undefined : sp.door;
  const rawWho = Array.isArray(sp.who)
    ? undefined
    : sp.who ?? (Array.isArray(sp.invited_by) ? undefined : sp.invited_by);
  const rawLang = Array.isArray(sp.lang) ? undefined : sp.lang;
  return {
    door: normalizeWelcomeDoor(rawDoor),
    who: passWho(rawWho),
    lang: normalizeConciergeLocale(rawLang),
  };
}

export function buildWelcomePath(opts: {
  door?: WelcomeDoor;
  who?: string | null;
  lang?: CeLocale;
}): string {
  const door = normalizeWelcomeDoor(opts.door);
  const lang = normalizeConciergeLocale(opts.lang);
  const cleanWho = opts.who ? passWho(opts.who) : null;
  const params = new URLSearchParams();
  params.set("door", door);
  params.set("lang", lang);
  if (cleanWho) params.set("who", `@${cleanWho}`);
  return `/welcome?${params.toString()}`;
}

export function buildDualDoorInviteLinks(opts: {
  door?: WelcomeDoor;
  inviterHandle?: string | null;
  locale?: CeLocale;
  appId?: string;
  shareHost?: string;
}): DualDoorInviteLinks {
  const door = normalizeWelcomeDoor(opts.door);
  const lang = normalizeConciergeLocale(opts.locale);
  const cleanInviter = opts.inviterHandle ? passWho(opts.inviterHandle) : null;
  const host = shareHost(opts.shareHost);
  const path = buildWelcomePath({ door, who: cleanInviter, lang });
  const canonicalWelcomeUrl = `https://${host}${path}`;

  const rawAppId = (opts.appId ?? process.env.NEXT_PUBLIC_APP_ID ?? PORTAL_APP_ID).trim();
  const safeAppId = WORLD_APP_ID_RE.test(rawAppId) ? rawAppId : PORTAL_APP_ID;
  const worldAppUniversalUrl = `https://world.org/mini-app?app_id=${safeAppId}&path=${encodeURIComponent(path)}`;

  // Counterparty / shareable Trust Bureau links remain clean (never append self-check flags).
  const trustParams = new URLSearchParams();
  trustParams.set("lang", lang);
  if (cleanInviter) trustParams.set("q", `@${cleanInviter}`);
  const trustBureauUrl = `https://fluxnimbusai.com/tandabill/trust/?${trustParams.toString()}`;

  const whoPrefix = cleanInviter ? `@${cleanInviter}` : null;
  const titles: Record<CeLocale, Record<WelcomeDoor, string>> = {
    en: {
      tandabill: "Join a shared bill on TandaBill",
      trust: "Check standing on TandaHBS Trust",
      both: "Explore TandaBill & TandaHBS Trust",
    },
    es: {
      tandabill: "Unete a una cuenta compartida en TandaBill",
      trust: "Consulta el historial en TandaHBS Trust",
      both: "Explora TandaBill y TandaHBS Trust",
    },
    pt: {
      tandabill: "Entre em uma vaquinha no TandaBill",
      trust: "Verifique o historico no TandaHBS Trust",
      both: "Explore TandaBill e TandaHBS Trust",
    },
    id: {
      tandabill: "Gabung patungan di TandaBill",
      trust: "Cek riwayat di TandaHBS Trust",
      both: "Jelajahi TandaBill dan TandaHBS Trust",
    },
  };

  const bodies: Record<CeLocale, Record<WelcomeDoor, string>> = {
    en: {
      tandabill:
        `${whoPrefix ?? "A friend"} invited you to split bills in isolated World Chain escrow: $0.00 MVP protocol fee, direct claimSettlement() payouts, and 72h refundExpired() self-rescue.`,
      trust:
        `${whoPrefix ?? "A friend"} shared TandaHBS Trust: inspect calm 6-chain behavioral standing for any @username or wallet without connecting yours first.`,
      both:
        `${whoPrefix ?? "A friend"} invited you to TandaBill ($0.00 fee escrow with claimSettlement() & 72h refundExpired()) and TandaHBS Trust (6-chain standing checks without connecting a wallet).`,
    },
    es: {
      tandabill:
        `${whoPrefix ?? "Un amigo"} te invito a dividir tandas y cuentas en deposito aislado sobre World Chain: tarifa $0.00 (0 bps), cobro con claimSettlement() y rescate de 72h via refundExpired().`,
      trust:
        `${whoPrefix ?? "Un amigo"} compartio TandaHBS Trust: revisa el historial en 6 redes de cualquier @username o billetera sin conectar la tuya primero.`,
      both:
        `${whoPrefix ?? "Un amigo"} te invito a TandaBill (deposito $0.00 con claimSettlement() y rescate 72h refundExpired()) y TandaHBS Trust (consulta en 6 redes sin conectar billetera).`,
    },
    pt: {
      tandabill:
        `${whoPrefix ?? "Um amigo"} convidou voce para dividir vaquinhas em custodia isolada na World Chain: taxa $0.00 (0 bps), saque via claimSettlement() e resgate em 72h via refundExpired().`,
      trust:
        `${whoPrefix ?? "Um amigo"} compartilhou o TandaHBS Trust: consulte o historico em 6 redes de qualquer @username ou carteira sem conectar a sua.`,
      both:
        `${whoPrefix ?? "Um amigo"} convidou voce para o TandaBill (custodia taxa $0.00 com claimSettlement() e resgate 72h refundExpired()) e o TandaHBS Trust (consulta em 6 redes sem conectar carteira).`,
    },
    id: {
      tandabill:
        `${whoPrefix ?? "Teman Anda"} mengajak patungan di escrow terpisah World Chain: biaya protokol $0.00 (0 bps), tarik lewat claimSettlement(), dan pemulihan 72 jam via refundExpired().`,
      trust:
        `${whoPrefix ?? "Teman Anda"} membagikan TandaHBS Trust: periksa rekam jejak 6 jaringan untuk @username atau dompet mana saja tanpa menghubungkan dompet Anda.`,
      both:
        `${whoPrefix ?? "Teman Anda"} mengajak Anda ke TandaBill (escrow biaya $0.00 dengan claimSettlement() dan pemulihan 72h refundExpired()) serta TandaHBS Trust (cek 6 jaringan tanpa koneksi dompet).`,
    },
  };

  return {
    canonicalWelcomeUrl,
    worldAppUniversalUrl,
    trustBureauUrl,
    shareTitle: titles[lang][door],
    shareText: bodies[lang][door],
  };
}

const STAGE_COPY: Record<
  CeLocale,
  Record<
    UserLifecycleStage,
    { label: string; headline: string; summary: string; primary: string; secondary: string }
  >
> = {
  en: {
    invited_arrival: {
      label: "Stage 1 · Welcome",
      headline: "Start with zero commitment",
      summary:
        "Walk through the 60-second sandbox or inspect any @username on TandaHBS Trust before ever locking funds.",
      primary: "Open 60s Try TandaBill",
      secondary: "Check @peer on TandaHBS Trust",
    },
    explored_sandbox: {
      label: "Stage 2 · Ready to Try",
      headline: "Rehearse a 0.02 USDC split or check your circle",
      summary:
        "Live MVP bills carry a $0.00 (0 bps) protocol fee, exact 5-minute approvals, and 72h refundExpired() recovery.",
      primary: "Start 0.02 USDC Micro-Split",
      secondary: "Open Welcome Door",
    },
    active_circle: {
      label: "Stage 3 · Active Circle",
      headline: "Keep your open bill moving calmly",
      summary:
        "Review seat confirmations, check the 1h safety hold, or send a functional nudge to an unfunded seat.",
      primary: "Open My Active Bills",
      secondary: "Invite Another Friend",
    },
    claim_or_rescue_ready: {
      label: "Stage 4 · Action Ready",
      headline: "Funds ready to claim or rescue",
      summary:
        "Pull settled payouts directly via claimSettlement() or recover expired escrow 100% penalty-free via refundExpired().",
      primary: "Claim or Rescue Now",
      secondary: "Verify Receipts in Explorer",
    },
    trusted_repeater: {
      label: "Stage 5 · Trusted Circle",
      headline: "Your World Chain splits are verified",
      summary:
        "Reuse your trusted circle with smart prefill amounts or share your TandaHBS Trust report with new peers.",
      primary: "Start Next Group Split",
      secondary: "Share TandaBill & Trust",
    },
    co_builder_advocate: {
      label: "Stage 6 · Co-Builder",
      headline: "Your feedback helps shape TandaBill",
      summary:
        "Track your Gate-0 Kaizen receipts and see public improvements shipped from community notes below.",
      primary: "Start a New Split",
      secondary: "View Contributions Portal",
    },
  },
  es: {
    invited_arrival: {
      label: "Etapa 1 · Bienvenida",
      headline: "Comienza sin compromiso ni billetera",
      summary:
        "Recorre la guia de 60 segundos o consulta cualquier @username en TandaHBS Trust antes de bloquear fondos.",
      primary: "Abrir guia de 60s",
      secondary: "Consultar TandaHBS Trust",
    },
    explored_sandbox: {
      label: "Etapa 2 · Listo para probar",
      headline: "Prueba una division de 0.02 USDC",
      summary:
        "Las cuentas MVP tienen tarifa $0.00 (0 bps), aprobacion exacta por 5 minutos y rescate a las 72h via refundExpired().",
      primary: "Crear prueba de 0.02 USDC",
      secondary: "Abrir puerta de bienvenida",
    },
    active_circle: {
      label: "Etapa 3 · Circulo activo",
      headline: "Sigue tu cuenta abierta sin presion",
      summary:
        "Revisa confirmaciones, la espera de seguridad de 1h o envia un aviso funcional a quien falta por fondear.",
      primary: "Ver mis cuentas activas",
      secondary: "Invitar a un amigo",
    },
    claim_or_rescue_ready: {
      label: "Etapa 4 · Accion disponible",
      headline: "Tienes fondos listos para cobrar o rescatar",
      summary:
        "Retira tu parte con claimSettlement() o recupera tu deposito tras 72h sin penalizacion con refundExpired().",
      primary: "Cobrar o rescatar ahora",
      secondary: "Ver recibos en Explorer",
    },
    trusted_repeater: {
      label: "Etapa 5 · Circulo verificado",
      headline: "Tus tandas en World Chain estan verificadas",
      summary:
        "Vuelve a dividir con tu circulo habitual o comparte tu historial TandaHBS Trust con nuevos participantes.",
      primary: "Crear nueva tanda",
      secondary: "Compartir TandaBill y Trust",
    },
    co_builder_advocate: {
      label: "Etapa 6 · Co-constructor",
      headline: "Tu opinion mejora TandaBill",
      summary:
        "Consulta tus recibos Gate-0 y las mejoras publicadas a partir de notas reales de la comunidad.",
      primary: "Crear una nueva cuenta",
      secondary: "Abrir portal de aportes",
    },
  },
  pt: {
    invited_arrival: {
      label: "Etapa 1 · Boas-vindas",
      headline: "Comece sem conectar carteira",
      summary:
        "Faca o tour de 60 segundos ou consulte qualquer @username no TandaHBS Trust antes de depositar.",
      primary: "Abrir guia de 60s",
      secondary: "Consultar TandaHBS Trust",
    },
    explored_sandbox: {
      label: "Etapa 2 · Pronto para testar",
      headline: "Teste uma divisao de 0.02 USDC",
      summary:
        "Vaquinhas MVP tem taxa $0.00 (0 bps), aprovacao exata de 5 minutos e resgate de 72h via refundExpired().",
      primary: "Criar teste de 0.02 USDC",
      secondary: "Abrir pagina de boas-vindas",
    },
    active_circle: {
      label: "Etapa 3 · Grupo ativo",
      headline: "Acompanhe seu grupo com calma",
      summary:
        "Veja confirmacoes, a espera de seguranca de 1h ou envie um lembrete funcional a quem ainda nao depositou.",
      primary: "Ver minhas contas",
      secondary: "Convidar um amigo",
    },
    claim_or_rescue_ready: {
      label: "Etapa 4 · Acao disponivel",
      headline: "Valores prontos para saque ou resgate",
      summary:
        "Saque sua parte com claimSettlement() ou recupere 100% apos 72h sem penalidade com refundExpired().",
      primary: "Sacar ou resgatar agora",
      secondary: "Ver recibos no Explorer",
    },
    trusted_repeater: {
      label: "Etapa 5 · Circulo confiavel",
      headline: "Seu historico na World Chain esta ativo",
      summary:
        "Repita uma vaquinha com amigos habituais ou compartilhe sua consulta TandaHBS Trust com novos pares.",
      primary: "Iniciar proxima divisao",
      secondary: "Compartilhar TandaBill e Trust",
    },
    co_builder_advocate: {
      label: "Etapa 6 · Co-construtor",
      headline: "Seu feedback ajuda a evoluir o TandaBill",
      summary:
        "Acompanhe seus recibos Gate-0 e melhorias publicadas em aberto a partir de sugestoes reais.",
      primary: "Criar nova divisao",
      secondary: "Ver portal de contribuicoes",
    },
  },
  id: {
    invited_arrival: {
      label: "Tahap 1 · Selamat Datang",
      headline: "Mulai tanpa koneksi dompet",
      summary:
        "Coba panduan 60 detik atau periksa @username mana saja di TandaHBS Trust sebelum mengunci dana.",
      primary: "Buka panduan 60 detik",
      secondary: "Cek TandaHBS Trust",
    },
    explored_sandbox: {
      label: "Tahap 2 · Siap Mencoba",
      headline: "Latih patungan mikro 0.02 USDC",
      summary:
        "Patungan MVP bebas biaya protokol $0.00 (0 bps), izin tepat 5 menit, dan pemulihan 72 jam via refundExpired().",
      primary: "Buat uji 0.02 USDC",
      secondary: "Buka pintu sambutan",
    },
    active_circle: {
      label: "Tahap 3 · Lingkar Aktif",
      headline: "Pantau patungan terbuka Anda",
      summary:
        "Cek konfirmasi peserta, jeda aman 1 jam, atau kirim pengingat fungsional ke anggota yang belum menyetor.",
      primary: "Lihat patungan aktif",
      secondary: "Undang teman lain",
    },
    claim_or_rescue_ready: {
      label: "Tahap 4 · Siap Tindakan",
      headline: "Dana siap ditarik atau dipulihkan",
      summary:
        "Tarik bagian Anda langsung lewat claimSettlement() atau pulihkan 100% dana kedaluwarsa tanpa penalti via refundExpired().",
      primary: "Tarik atau pulihkan",
      secondary: "Lihat bukti di Explorer",
    },
    trusted_repeater: {
      label: "Tahap 5 · Lingkar Terpercaya",
      headline: "Riwayat World Chain Anda terverifikasi",
      summary:
        "Ulangi patungan dengan teman langganan atau bagikan profil TandaHBS Trust Anda kepada rekan baru.",
      primary: "Mulai patungan baru",
      secondary: "Bagikan TandaBill & Trust",
    },
    co_builder_advocate: {
      label: "Tahap 6 · Rekan Pembangun",
      headline: "Masukan Anda membentuk TandaBill",
      summary:
        "Pantau tanda terima Gate-0 Anda dan lihat perbaikan publik yang lahir dari laporan komunitas.",
      primary: "Buat patungan baru",
      secondary: "Buka portal kontribusi",
    },
  },
};

export function matchShippedLoopsForReceipts(
  receipts: SavedConciergeReceipt[],
): ShippedCeLoop[] {
  if (!receipts.length) return SHIPPED_CE_LOOPS.slice(0, 3);
  const topics = new Set(
    receipts
      .map((r) => r.frictionTopic)
      .filter((t): t is CeFrictionTopic => Boolean(t)),
  );
  const prioritized: ShippedCeLoop[] = [];
  for (const loop of SHIPPED_CE_LOOPS) {
    const id = loop.id;
    const match =
      (topics.has("invite-flow") && id === "KZ-SHIPPED-01") ||
      (topics.has("guest-limits") && (id === "KZ-SHIPPED-02" || id === "KZ-SHIPPED-05")) ||
      (topics.has("approvals") && id === "KZ-SHIPPED-04") ||
      (topics.has("agent-json") && id === "KZ-SHIPPED-03") ||
      (topics.has("refund-72h") && id === "KZ-SHIPPED-05");
    if (match) prioritized.push(loop);
  }
  for (const loop of SHIPPED_CE_LOOPS) {
    if (!prioritized.some((p) => p.id === loop.id) && prioritized.length < 3) {
      prioritized.push(loop);
    }
  }
  return prioritized;
}

export function deriveUserLifecyclePlan(input: ConciergeStageInput): ConciergeLifecyclePlan {
  const locale = normalizeConciergeLocale(input.locale);
  const door = normalizeWelcomeDoor(input.preferredDoor);
  const claimOrRescueCount = Math.max(0, Number(input.claimOrRescueCount ?? 0));
  const openBillsCount = Math.max(0, Number(input.openBillsCount ?? 0));
  const settledBillsCount = Math.max(0, Number(input.settledBillsCount ?? 0));
  const savedReceipts = Array.isArray(input.savedReceipts) ? input.savedReceipts : [];

  let stage: UserLifecycleStage = "invited_arrival";
  if (claimOrRescueCount > 0) {
    stage = "claim_or_rescue_ready";
  } else if (openBillsCount > 0) {
    stage = "active_circle";
  } else if (savedReceipts.length > 0) {
    stage = "co_builder_advocate";
  } else if (settledBillsCount >= 1) {
    stage = "trusted_repeater";
  } else if (input.exploredSandbox || input.signedIn) {
    stage = "explored_sandbox";
  }

  const stageNumber = LIFECYCLE_STAGES.indexOf(stage) + 1;
  const copy = STAGE_COPY[locale][stage];
  const inviterQuery = input.invitedBy ? `&to=${encodeURIComponent(`@${passWho(input.invitedBy) ?? input.invitedBy}`)}` : "";

  let primaryCtaHref = `/try?invited=1&lang=${locale}`;
  let secondaryCtaHref = `https://fluxnimbusai.com/tandabill/trust/?lang=${locale}`;

  if (stage === "invited_arrival") {
    primaryCtaHref = door === "trust" ? `/welcome?door=trust&lang=${locale}` : `/try?invited=1&lang=${locale}`;
    secondaryCtaHref = `https://fluxnimbusai.com/tandabill/trust/?lang=${locale}`;
  } else if (stage === "explored_sandbox") {
    primaryCtaHref = `/create?preset=micro${inviterQuery}`;
    secondaryCtaHref = `/welcome?door=${door}&lang=${locale}`;
  } else if (stage === "active_circle" || stage === "claim_or_rescue_ready") {
    primaryCtaHref = "/bills";
    secondaryCtaHref = stage === "claim_or_rescue_ready" ? "/proofs" : `/welcome?door=${door}&lang=${locale}`;
  } else if (stage === "trusted_repeater") {
    primaryCtaHref = `/create${inviterQuery ? `?${inviterQuery.slice(1)}` : ""}`;
    secondaryCtaHref = `/welcome?door=both&lang=${locale}`;
  } else {
    primaryCtaHref = `/create`;
    secondaryCtaHref = "https://fluxnimbusai.com/tandabill/rewards/#contribute";
  }

  return {
    stage,
    stageNumber,
    stageLabel: copy.label,
    headline: copy.headline,
    summary: copy.summary,
    primaryCtaLabel: copy.primary,
    primaryCtaHref,
    secondaryCtaLabel: copy.secondary,
    secondaryCtaHref,
    matchedShippedLoops: matchShippedLoopsForReceipts(savedReceipts),
  };
}

export function readConciergeMemory(): ConciergeMemory | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CONCIERGE_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ConciergeMemory>;
    if (!parsed || typeof parsed !== "object") return null;
    return {
      preferredDoor: normalizeWelcomeDoor(parsed.preferredDoor),
      locale: normalizeConciergeLocale(parsed.locale),
      invitedBy: parsed.invitedBy ? passWho(parsed.invitedBy) : null,
      exploredSandbox: Boolean(parsed.exploredSandbox),
      checkedPeer: Boolean(parsed.checkedPeer),
      firstSeenIso: typeof parsed.firstSeenIso === "string" ? parsed.firstSeenIso : new Date().toISOString(),
      updatedAtIso: typeof parsed.updatedAtIso === "string" ? parsed.updatedAtIso : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export function writeConciergeMemory(patch: Partial<ConciergeMemory>): ConciergeMemory {
  const nowIso = new Date().toISOString();
  const prev = readConciergeMemory();
  const next: ConciergeMemory = {
    preferredDoor: normalizeWelcomeDoor(patch.preferredDoor ?? prev?.preferredDoor ?? "both"),
    locale: normalizeConciergeLocale(patch.locale ?? prev?.locale ?? "en"),
    invitedBy:
      patch.invitedBy !== undefined
        ? patch.invitedBy
          ? passWho(patch.invitedBy)
          : null
        : prev?.invitedBy ?? null,
    exploredSandbox: Boolean(patch.exploredSandbox ?? prev?.exploredSandbox ?? false),
    checkedPeer: Boolean(patch.checkedPeer ?? prev?.checkedPeer ?? false),
    firstSeenIso: prev?.firstSeenIso ?? nowIso,
    updatedAtIso: nowIso,
  };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(CONCIERGE_STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* fail-soft when storage blocked */
    }
  }
  return next;
}

export function readSavedKaizenReceipts(): SavedConciergeReceipt[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KAIZEN_RECEIPTS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (r): r is SavedConciergeReceipt =>
          Boolean(r) &&
          typeof r.receiptId === "string" &&
          r.receiptId.startsWith("KZ-"),
      )
      .slice(0, MAX_SAVED_RECEIPTS);
  } catch {
    return [];
  }
}

export function recordSavedKaizenReceipt(
  receipt: SavedConciergeReceipt,
): SavedConciergeReceipt[] {
  const existing = readSavedKaizenReceipts();
  const deduped = [
    receipt,
    ...existing.filter((r) => r.receiptId !== receipt.receiptId),
  ].slice(0, MAX_SAVED_RECEIPTS);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(KAIZEN_RECEIPTS_KEY, JSON.stringify(deduped));
    } catch {
      /* fail-soft */
    }
  }
  return deduped;
}

export function summarizePersonalConciergeMemory(): ConciergeMemorySummary {
  if (typeof window === "undefined") {
    return {
      hasConciergeProfile: false,
      savedReceiptsCount: 0,
      billContextsCount: 0,
      contactsCount: 0,
      totalLocalItems: 0,
    };
  }
  const hasConciergeProfile = Boolean(readConciergeMemory());
  const savedReceiptsCount = readSavedKaizenReceipts().length;
  let billContextsCount = 0;
  let contactsCount = 0;
  try {
    const rawCtx = window.localStorage.getItem(BILL_CTX_KEY);
    if (rawCtx) {
      const obj = JSON.parse(rawCtx);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        billContextsCount = Object.keys(obj).length;
      }
    }
  } catch {
    billContextsCount = 0;
  }
  try {
    const rawContacts = window.localStorage.getItem(CONTACT_MEM_KEY);
    if (rawContacts) {
      const obj = JSON.parse(rawContacts);
      if (obj && typeof obj === "object" && !Array.isArray(obj)) {
        contactsCount = Object.keys(obj).length;
      }
    }
  } catch {
    contactsCount = 0;
  }
  return {
    hasConciergeProfile,
    savedReceiptsCount,
    billContextsCount,
    contactsCount,
    totalLocalItems:
      (hasConciergeProfile ? 1 : 0) +
      savedReceiptsCount +
      billContextsCount +
      contactsCount,
  };
}

export function clearPersonalConciergeMemory(): ConciergeMemorySummary {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.removeItem(CONCIERGE_STORAGE_KEY);
      window.localStorage.removeItem(KAIZEN_RECEIPTS_KEY);
      window.localStorage.removeItem(BILL_CTX_KEY);
      window.localStorage.removeItem(CONTACT_MEM_KEY);
    } catch {
      /* fail-soft */
    }
  }
  return summarizePersonalConciergeMemory();
}
