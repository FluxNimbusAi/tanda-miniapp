"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import Link from "next/link";
import type {
  FairnessAuditResult,
  HistoricInsightsResult,
  TrustAttestationEnvelope,
  TwoPartTrustResult,
} from "@/lib/multichainTrustEngine";
import {
  verifyTrustAttestationClient,
  type AttestationVerificationResult,
  type CircleReadinessEvaluation,
} from "@/lib/trustCircleEvaluator";

export type TrustLocale = "en" | "es" | "pt" | "id";
export type StudioTabId = "dossier" | "circle" | "verifier";

export interface TrustDossierStudioProps {
  viewerAddress?: string | null;
  viewerUsername?: string | null;
  initialLang?: TrustLocale;
  initialTab?: StudioTabId;
  initialQuery?: string | null;
  initialWallets?: string | null;
  initialAmount?: string | null;
}

const VALID_LOCALES: ReadonlyArray<TrustLocale> = ["en", "es", "pt", "id"];

export function normalizeTrustLocale(raw?: string | null): TrustLocale {
  const cleaned = (raw ?? "").trim().toLowerCase().slice(0, 2);
  if (cleaned === "es" || cleaned === "pt" || cleaned === "id") return cleaned;
  return "en";
}

export function normalizeStudioTab(
  raw?: string | null,
  hasCircleWallets = false,
): StudioTabId {
  const cleaned = (raw ?? "").trim().toLowerCase();
  if (cleaned === "circle" || cleaned === "compare" || cleaned === "roster") return "circle";
  if (cleaned === "verifier" || cleaned === "verify" || cleaned === "receipt") return "verifier";
  if (cleaned === "dossier" || cleaned === "scan" || cleaned === "wallet") return "dossier";
  return hasCircleWallets ? "circle" : "dossier";
}

interface TrustUiStrings {
  langSwitcherLabel: string;
  overviewRegionLabel: string;
  kicker: string;
  heading: string;
  zeroFeeBadge: string;
  lead: string;
  tablistLabel: string;
  tabs: Record<StudioTabId, string>;
  searchRegionLabel: string;
  queryLabel: string;
  queryPlaceholder: string;
  queryHelp: string;
  presetSamAltman: string;
  presetSelf: string;
  presetBaseline: string;
  presetCircle150: string;
  scanBtnIdle: string;
  scanBtnBusy: string;
  errEmptyQuery: string;
  errScanUnavailable: string;
  errScanNetwork: string;
  scoreCardTitle: string;
  assuranceWord: string;
  bandCardTitle: string;
  humanLabel: string;
  guestLabel: string;
  agentLabel: string;
  permit2CardTitle: string;
  permit2CheckedFallback: string;
  cleanSlateFallback: string;
  hillChainsWord: string;
  twoPartHeading: string;
  twoPartBadge: string;
  part1Label: string;
  part2Label: string;
  multichainHeading: string;
  activeChainsWord: string;
  verifiedTxsWord: string;
  cadence480Label: string;
  horizon1y: string;
  horizon90_365: string;
  horizon30_90: string;
  horizon0_30: string;
  narrativeHeading: string;
  fairnessHeading: string;
  protectionsWord: string;
  floorBadgePrefix: string;
  noPaidBoosts: string;
  nextUnlockPrefix: string;
  cautionHeading: string;
  copyReceiptBtn: string;
  shareDeepLinkBtn: string;
  copiedMsg: string;
  linkCopiedMsg: string;
  copyFailedMsg: string;
  circleSeatsLabel: string;
  circleSeatsHelp: string;
  billTotalLabel: string;
  evalCircleIdle: string;
  evalCircleBusy: string;
  startSplitCta: string;
  startPrefilledSplitCta: string;
  shareCircleLinkBtn: string;
  openPublicCompareLabel: string;
  errCircleSeatCount: string;
  errCircleAmount: string;
  errCircleFailed: string;
  errCircleNetwork: string;
  circleScoreTitle: string;
  verdictReady: string;
  verdictMilestone: string;
  verdictCaution: string;
  independentSeatsTitle: string;
  weakestLinkTitle: string;
  milestonePlanTitle: string;
  seatWord: string;
  cautionWord: string;
  clearWord: string;
  verifierInputLabel: string;
  verifyReceiptBtn: string;
  loadCurrentReceiptBtn: string;
  simulateTamperBtn: string;
  hintScanFirst: string;
  hintLoadedActive: string;
  hintVerifiedCanonical: string;
  hintLoadBeforeTamper: string;
  hintTamperApplied: string;
  hintInvalidJson: string;
  validReceiptLabel: string;
  tamperedReceiptLabel: string;
  invalidReceiptLabel: string;
  expiredWord: string;
  subjectLabel: string;
  bandScoreLabel: string;
  digestMatchLabel: string;
  matchWord: string;
  mismatchWord: string;
  chainsDecodedLabel: string;
  cautionsDecodedLabel: string;
  noneWord: string;
  reasonsLabel: string;
  privacyShieldBadge: string;
  modeSimpleBtn: string;
  modeTechnicalBtn: string;
  technicalSummaryLabel: string;
  ceremonyExpress: string;
  ceremonyGuided: string;
  ceremonyMacro: string;
  exactSharesPrefix: string;
  zeroDriftSuffix: string;
  accountFallbackPrefix: string;
  scanningStatusMsg: string;
  evaluatingCircleStatusMsg: string;
}

const TRUST_UI: Record<TrustLocale, TrustUiStrings> = {
  en: {
    langSwitcherLabel: "Display language",
    overviewRegionLabel: "TandaHBS Trust Studio overview",
    kicker: "TandaHBS Wallet Trust Scan · Digital Receipt Standard",
    heading: "Historic Dossier & Circle Pre-Check",
    zeroFeeBadge: "$0.00 Protocol Fee · Non-Punitive",
    lead: "Check any World @username or 0x wallet across 6 blockchains before you split or pay — see activity history, caution flags, circle comfort, and verified receipts.",
    tablistLabel: "TandaHBS Trust Studio sections",
    tabs: {
      dossier: "Historic Dossier",
      circle: "Circle Pre-Check",
      verifier: "Receipt Verifier",
    },
    searchRegionLabel: "Wallet standing lookup",
    queryLabel: "Wallet address or World @username",
    queryPlaceholder: "@username or 0x...",
    queryHelp: "Accepts any 42-character 0x address or World @username across 6 EVM chains.",
    presetSamAltman: "Inspect @samaltman",
    presetSelf: "My Standing",
    presetBaseline: "vitalik.eth",
    presetCircle150: "2-Seat $150 Split",
    scanBtnIdle: "Run Trust Scan",
    scanBtnBusy: "Scanning...",
    errEmptyQuery: "Enter a 0x wallet address or World @username.",
    errScanUnavailable: "Unable to scan wallet standing right now.",
    errScanNetwork: "Network issue while fetching TandaHBS standing.",
    scoreCardTitle: "Trust Score & 90% CI",
    assuranceWord: "Assurance",
    bandCardTitle: "Canonical Band & Caps",
    humanLabel: "Human",
    guestLabel: "Guest",
    agentLabel: "Agent",
    permit2CardTitle: "Account Hygiene & Steadiness",
    permit2CheckedFallback: "Approvals Checked",
    cleanSlateFallback: "Clean Slate",
    hillChainsWord: "Chain breadth",
    twoPartHeading: "Two-Part Score Separation",
    twoPartBadge: "Part 1 Independent of TandaBill",
    part1Label: "Part 1 · 6-Chain Wallet Usage",
    part2Label: "Part 2 · TandaBill Escrow Stewardship",
    multichainHeading: "6-Chain Zero-API Telemetry & World Chain Horizons",
    activeChainsWord: "active chains",
    verifiedTxsWord: "verified txs",
    cadence480Label: "World Chain 480 Activity Horizons",
    horizon1y: "Prior 1y+",
    horizon90_365: "90d–1y",
    horizon30_90: "30d–90d",
    horizon0_30: "Last 30d",
    narrativeHeading: "Historic Narrative & Permit2 Hygiene",
    fairnessHeading: "Fairness Guarantees",
    protectionsWord: "Protections",
    floorBadgePrefix: "Floor",
    noPaidBoosts: "No Paid Boosts",
    nextUnlockPrefix: "Next unlock",
    cautionHeading: "Active Caution Indicators",
    copyReceiptBtn: "Copy Signed Receipt",
    shareDeepLinkBtn: "Share Deep Link",
    copiedMsg: "Copied",
    linkCopiedMsg: "Link copied",
    copyFailedMsg: "Copy failed",
    circleSeatsLabel: "Circle participant seats (2–8 addresses or @usernames, one per line)",
    circleSeatsHelp: "Evaluates weakest-link trust cap, independent seat diversity, and milestone tranches.",
    billTotalLabel: "Bill total (USDC)",
    evalCircleIdle: "Evaluate Circle Standing",
    evalCircleBusy: "Evaluating Circle...",
    startSplitCta: "Start Split at /create",
    startPrefilledSplitCta: "Prefill Split at /create",
    shareCircleLinkBtn: "Share Circle Link",
    openPublicCompareLabel: "Public Web Circle Oracle",
    errCircleSeatCount: "Enter between 2 and 8 participant wallets or @usernames.",
    errCircleAmount: "Enter a bill total between 0.01 and 1,000,000 USDC.",
    errCircleFailed: "Circle evaluation failed.",
    errCircleNetwork: "Network issue while evaluating circle roster.",
    circleScoreTitle: "Circle Readiness Score",
    verdictReady: "Ready Within Comfort",
    verdictMilestone: "Milestone Split Recommended",
    verdictCaution: "Caution Review Recommended",
    independentSeatsTitle: "Independent Seats",
    weakestLinkTitle: "Weakest-Link Cap",
    milestonePlanTitle: "Milestone Plan",
    seatWord: "Seat",
    cautionWord: "caution",
    clearWord: "Clear",
    verifierInputLabel: "EIP-712 TrustAttestation JSON envelope",
    verifyReceiptBtn: "Verify Receipt",
    loadCurrentReceiptBtn: "Load Current Receipt",
    simulateTamperBtn: "Simulate Tamper Check",
    hintScanFirst: "Scan a wallet in Historic Dossier first to load an envelope.",
    hintLoadedActive: "Loaded active EIP-712 TrustAttestation from Historic Dossier.",
    hintVerifiedCanonical: "Verified envelope digest and EIP-712 domain against canonical JSON.",
    hintLoadBeforeTamper: "Load or paste an attestation envelope before running a tamper check.",
    hintTamperApplied: "Modified score100 without re-signing digestSha256; digest mismatch surfaced below.",
    hintInvalidJson: "Current input is not valid JSON; load a clean envelope first.",
    validReceiptLabel: "Authentic EIP-712 Receipt Verified",
    tamperedReceiptLabel: "Tampered or Digest Mismatch Detected",
    invalidReceiptLabel: "Receipt Not Valid",
    expiredWord: "Expired",
    subjectLabel: "Subject",
    bandScoreLabel: "Band / Score",
    digestMatchLabel: "Digest match",
    matchWord: "Match",
    mismatchWord: "Mismatch",
    chainsDecodedLabel: "Chains decoded",
    cautionsDecodedLabel: "Cautions decoded",
    noneWord: "None",
    reasonsLabel: "Reasons",
    privacyShieldBadge: "Balances Private · Comfort Verified",
    modeSimpleBtn: "Simple View",
    modeTechnicalBtn: "Proof & Technical Details",
    technicalSummaryLabel: "Two-Part Breakdown, 6-Network Telemetry & Technical Proof",
    ceremonyExpress: "1-Tap Express Comfort (< $100 · $0.00 fee)",
    ceremonyGuided: "Guided Hold-to-Confirm ($100-$499 · $0.00 fee)",
    ceremonyMacro: "Staged Milestone Protection ($500+ · $0.00 fee)",
    exactSharesPrefix: "Exact USDC shares",
    zeroDriftSuffix: "0¢ drift",
    accountFallbackPrefix: "Account",
    scanningStatusMsg: "Scanning wallet standing",
    evaluatingCircleStatusMsg: "Evaluating circle standing",
  },
  es: {
    langSwitcherLabel: "Idioma de pantalla",
    overviewRegionLabel: "Resumen del Estudio TandaHBS Trust",
    kicker: "Escaneo TandaHBS · Estándar de Recibo Digital",
    heading: "Expediente Histórico y Pre-Chequeo de Círculo",
    zeroFeeBadge: "Tarifa $0.00 · No Punitivo",
    lead: "Revisa cualquier @usuario de World o cartera 0x en 6 blockchains antes de dividir o pagar — historial real, señales de precaución, límites del círculo y recibos verificados.",
    tablistLabel: "Secciones del Estudio TandaHBS Trust",
    tabs: {
      dossier: "Expediente Histórico",
      circle: "Pre-Chequeo Grupal",
      verifier: "Verificador EIP-712",
    },
    searchRegionLabel: "Consulta de reputación de billetera",
    queryLabel: "Dirección 0x o @usuario de World",
    queryPlaceholder: "@usuario o 0x...",
    queryHelp: "Acepta cualquier dirección 0x de 42 caracteres o @usuario de World en 6 redes EVM.",
    presetSamAltman: "Inspeccionar @samaltman",
    presetSelf: "Mi Reputación",
    presetBaseline: "vitalik.eth",
    presetCircle150: "División 2 Asientos $150",
    scanBtnIdle: "Escanear Confianza",
    scanBtnBusy: "Escaneando...",
    errEmptyQuery: "Ingresa una dirección 0x o @usuario de World.",
    errScanUnavailable: "No se pudo consultar la reputación en este momento.",
    errScanNetwork: "Problema de red al consultar TandaHBS.",
    scoreCardTitle: "Puntaje e IC 90%",
    assuranceWord: "Certeza",
    bandCardTitle: "Banda Canónica y Límites",
    humanLabel: "Humano",
    guestLabel: "Invitado",
    agentLabel: "Agente",
    permit2CardTitle: "Permit2 y Cadencia",
    permit2CheckedFallback: "Permit2 Revisado",
    cleanSlateFallback: "Inicio Limpio",
    hillChainsWord: "Amplitud de redes",
    twoPartHeading: "Separación de Puntaje en Dos Partes",
    twoPartBadge: "Parte 1 Independiente de TandaBill",
    part1Label: "Parte 1 · Uso Multicadena (6 Redes)",
    part2Label: "Parte 2 · Custodia en TandaBill",
    multichainHeading: "Telemetría de 6 Redes y Horizontes World Chain",
    activeChainsWord: "redes activas",
    verifiedTxsWord: "txs verificadas",
    cadence480Label: "Horizontes de Actividad en World Chain 480",
    horizon1y: "Más de 1a",
    horizon90_365: "90d–1a",
    horizon30_90: "30d–90d",
    horizon0_30: "Últimos 30d",
    narrativeHeading: "Narrativa Histórica e Higiene Permit2",
    fairnessHeading: "Protecciones de Equidad",
    protectionsWord: "Protecciones",
    floorBadgePrefix: "Piso",
    noPaidBoosts: "Sin Mejoras Pagadas",
    nextUnlockPrefix: "Siguiente nivel",
    cautionHeading: "Indicadores de Precaución Activos",
    copyReceiptBtn: "Copiar Recibo Firmado",
    shareDeepLinkBtn: "Compartir Enlace",
    copiedMsg: "Copiado",
    linkCopiedMsg: "Enlace copiado",
    copyFailedMsg: "Error al copiar",
    circleSeatsLabel: "Participantes del círculo (2 a 8 direcciones o @usuarios, uno por línea)",
    circleSeatsHelp: "Evalúa el límite de confianza del eslabón menor, independencia de asientos y tramos sugeridos.",
    billTotalLabel: "Total de la cuenta (USDC)",
    evalCircleIdle: "Evaluar Círculo",
    evalCircleBusy: "Evaluando...",
    startSplitCta: "Iniciar División en /create",
    startPrefilledSplitCta: "Prellenar División en /create",
    shareCircleLinkBtn: "Compartir Círculo",
    openPublicCompareLabel: "Oráculo Web Público",
    errCircleSeatCount: "Ingresa entre 2 y 8 billeteras o @usuarios.",
    errCircleAmount: "Ingresa un monto entre 0.01 y 1,000,000 USDC.",
    errCircleFailed: "No se pudo evaluar el círculo.",
    errCircleNetwork: "Problema de red al evaluar el círculo.",
    circleScoreTitle: "Puntaje de Preparación del Círculo",
    verdictReady: "Listo Dentro del Rango",
    verdictMilestone: "Se Recomienda Dividir por Hitos",
    verdictCaution: "Se Recomienda Revisión con Cautela",
    independentSeatsTitle: "Asientos Independientes",
    weakestLinkTitle: "Límite Eslabón Menor",
    milestonePlanTitle: "Plan por Hitos",
    seatWord: "Asiento",
    cautionWord: "alerta",
    clearWord: "Limpio",
    verifierInputLabel: "Sobre JSON EIP-712 TrustAttestation",
    verifyReceiptBtn: "Verificar Recibo",
    loadCurrentReceiptBtn: "Cargar Recibo Actual",
    simulateTamperBtn: "Simular Alteración",
    hintScanFirst: "Escanea primero una billetera en Expediente Histórico para cargar un recibo.",
    hintLoadedActive: "Recibo EIP-712 cargado desde Expediente Histórico.",
    hintVerifiedCanonical: "Resumen SHA-256 y dominio EIP-712 verificados contra JSON canónico.",
    hintLoadBeforeTamper: "Carga o pega un sobre de atestación antes de simular una alteración.",
    hintTamperApplied: "Se modificó score100 sin volver a firmar digestSha256; discrepancia detectada abajo.",
    hintInvalidJson: "El texto actual no es JSON válido; carga primero un recibo limpio.",
    validReceiptLabel: "Recibo EIP-712 Auténtico Verificado",
    tamperedReceiptLabel: "Alteración o Discrepancia de Resumen Detectada",
    invalidReceiptLabel: "Recibo No Válido",
    expiredWord: "Vencido",
    subjectLabel: "Sujeto",
    bandScoreLabel: "Banda / Puntaje",
    digestMatchLabel: "Resumen SHA-256",
    matchWord: "Coincide",
    mismatchWord: "No coincide",
    chainsDecodedLabel: "Redes decodificadas",
    cautionsDecodedLabel: "Alertas decodificadas",
    noneWord: "Ninguna",
    reasonsLabel: "Motivos",
    privacyShieldBadge: "Saldos Privados · Confort Verificado",
    modeSimpleBtn: "Vista Simple",
    modeTechnicalBtn: "Pruebas y Detalles Técnicos",
    technicalSummaryLabel: "Desglose en Dos Partes, Telemetría de 6 Redes y Prueba Técnica",
    ceremonyExpress: "Confort Exprés en 1 Toque (< $100 · tarifa $0.00)",
    ceremonyGuided: "Confirmación Guiada ($100-$499 · tarifa $0.00)",
    ceremonyMacro: "Protección por Hitos ($500+ · tarifa $0.00)",
    exactSharesPrefix: "Partes exactas en USDC",
    zeroDriftSuffix: "0¢ de desfase",
    accountFallbackPrefix: "Cuenta",
    scanningStatusMsg: "Escaneando reputación de billetera",
    evaluatingCircleStatusMsg: "Evaluando preparación del círculo",
  },
  pt: {
    langSwitcherLabel: "Idioma de exibição",
    overviewRegionLabel: "Visão geral do Estúdio TandaHBS Trust",
    kicker: "Análise TandaHBS · Padrão de Recibo Digital",
    heading: "Dossiê Histórico e Pré-Checagem de Círculo",
    zeroFeeBadge: "Taxa $0.00 · Não Punitivo",
    lead: "Verifique qualquer @usuário World ou carteira 0x em 6 blockchains antes de dividir ou pagar — histórico real, sinais de cautela, limites do círculo e recibos verificados.",
    tablistLabel: "Seções do Estúdio TandaHBS Trust",
    tabs: {
      dossier: "Dossiê Histórico",
      circle: "Pré-Checagem de Grupo",
      verifier: "Verificador EIP-712",
    },
    searchRegionLabel: "Consulta de reputação da carteira",
    queryLabel: "Endereço 0x ou @usuário World",
    queryPlaceholder: "@usuario ou 0x...",
    queryHelp: "Aceita qualquer endereço 0x de 42 caracteres ou @usuário World em 6 redes EVM.",
    presetSamAltman: "Inspecionar @samaltman",
    presetSelf: "Minha Reputação",
    presetBaseline: "vitalik.eth",
    presetCircle150: "Divisão 2 Lugares $150",
    scanBtnIdle: "Analisar Confiança",
    scanBtnBusy: "Analisando...",
    errEmptyQuery: "Informe um endereço 0x ou @usuário World.",
    errScanUnavailable: "Não foi possível consultar a reputação agora.",
    errScanNetwork: "Falha de rede ao buscar reputação TandaHBS.",
    scoreCardTitle: "Pontuação e IC 90%",
    assuranceWord: "Certeza",
    bandCardTitle: "Faixa Canônica e Limites",
    humanLabel: "Humano",
    guestLabel: "Convidado",
    agentLabel: "Agente",
    permit2CardTitle: "Higiene da Conta e Constância",
    permit2CheckedFallback: "Aprovações Verificadas",
    cleanSlateFallback: "Base Inicial",
    hillChainsWord: "Amplitude de redes",
    twoPartHeading: "Separação de Pontuação em Duas Partes",
    twoPartBadge: "Parte 1 Independente do TandaBill",
    part1Label: "Parte 1 · Uso Multichain (6 Redes)",
    part2Label: "Parte 2 · Custódia no TandaBill",
    multichainHeading: "Telemetria de 6 Redes e Horizontes World Chain",
    activeChainsWord: "redes ativas",
    verifiedTxsWord: "txs verificadas",
    cadence480Label: "Horizontes de Atividade na World Chain 480",
    horizon1y: "Mais de 1a",
    horizon90_365: "90d–1a",
    horizon30_90: "30d–90d",
    horizon0_30: "Últimos 30d",
    narrativeHeading: "Narrativa Histórica e Higiene Permit2",
    fairnessHeading: "Proteções de Equidade",
    protectionsWord: "Proteções",
    floorBadgePrefix: "Piso",
    noPaidBoosts: "Sem Impulsos Pagos",
    nextUnlockPrefix: "Próximo avanço",
    cautionHeading: "Indicadores de Cautela Ativos",
    copyReceiptBtn: "Copiar Recibo Assinado",
    shareDeepLinkBtn: "Compartilhar Link",
    copiedMsg: "Copiado",
    linkCopiedMsg: "Link copiado",
    copyFailedMsg: "Falha ao copiar",
    circleSeatsLabel: "Participantes do círculo (2 a 8 endereços ou @usuários, um por linha)",
    circleSeatsHelp: "Avalia o teto de confiança do menor elo, independência dos lugares e parcelas por marco.",
    billTotalLabel: "Total da conta (USDC)",
    evalCircleIdle: "Avaliar Círculo",
    evalCircleBusy: "Avaliando...",
    startSplitCta: "Iniciar Divisão em /create",
    startPrefilledSplitCta: "Preencher Divisão em /create",
    shareCircleLinkBtn: "Compartilhar Círculo",
    openPublicCompareLabel: "Oráculo Web Público",
    errCircleSeatCount: "Informe entre 2 e 8 carteiras ou @usuários.",
    errCircleAmount: "Informe um total entre 0.01 e 1,000,000 USDC.",
    errCircleFailed: "A avaliação do círculo falhou.",
    errCircleNetwork: "Falha de rede ao avaliar o círculo.",
    circleScoreTitle: "Pontuação de Prontidão do Círculo",
    verdictReady: "Pronto Dentro da Faixa",
    verdictMilestone: "Divisão por Marcos Recomendada",
    verdictCaution: "Revisão com Cautela Recomendada",
    independentSeatsTitle: "Lugares Independentes",
    weakestLinkTitle: "Teto do Menor Elo",
    milestonePlanTitle: "Plano por Marcos",
    seatWord: "Lugar",
    cautionWord: "alerta",
    clearWord: "Limpo",
    verifierInputLabel: "Envelope JSON EIP-712 TrustAttestation",
    verifyReceiptBtn: "Verificar Recibo",
    loadCurrentReceiptBtn: "Carregar Recibo Atual",
    simulateTamperBtn: "Simular Adulteração",
    hintScanFirst: "Analise primeiro uma carteira no Dossiê Histórico para carregar um recibo.",
    hintLoadedActive: "Recibo EIP-712 carregado do Dossiê Histórico.",
    hintVerifiedCanonical: "Resumo SHA-256 e domínio EIP-712 conferidos contra JSON canônico.",
    hintLoadBeforeTamper: "Carregue ou cole um envelope antes de simular adulteração.",
    hintTamperApplied: "score100 alterado sem re-assinar digestSha256; divergência exibida abaixo.",
    hintInvalidJson: "O texto atual não é JSON válido; carregue um envelope limpo primeiro.",
    validReceiptLabel: "Recibo EIP-712 Autêntico Verificado",
    tamperedReceiptLabel: "Adulteração ou Divergência de Resumo Detectada",
    invalidReceiptLabel: "Recibo Inválido",
    expiredWord: "Expirado",
    subjectLabel: "Sujeito",
    bandScoreLabel: "Faixa / Pontuação",
    digestMatchLabel: "Resumo SHA-256",
    matchWord: "Confere",
    mismatchWord: "Divergente",
    chainsDecodedLabel: "Redes decodificadas",
    cautionsDecodedLabel: "Alertas decodificados",
    noneWord: "Nenhum",
    reasonsLabel: "Motivos",
    privacyShieldBadge: "Saldos Privados · Conforto Verificado",
    modeSimpleBtn: "Visão Simples",
    modeTechnicalBtn: "Prova e Detalhes Técnicos",
    technicalSummaryLabel: "Divisão em Duas Partes, Telemetria de 6 Redes e Prova Técnica",
    ceremonyExpress: "Conforto Expresso em 1 Toque (< $100 · taxa $0.00)",
    ceremonyGuided: "Confirmação Guiada ($100-$499 · taxa $0.00)",
    ceremonyMacro: "Proteção por Marcos ($500+ · taxa $0.00)",
    exactSharesPrefix: "Cotas exatas em USDC",
    zeroDriftSuffix: "0¢ de desvio",
    accountFallbackPrefix: "Conta",
    scanningStatusMsg: "Analisando reputação da carteira",
    evaluatingCircleStatusMsg: "Avaliando prontidão do círculo",
  },
  id: {
    langSwitcherLabel: "Bahasa tampilan",
    overviewRegionLabel: "Ringkasan Studio TandaHBS Trust",
    kicker: "Pindai Dompet TandaHBS · Standar Tanda Terima Digital",
    heading: "Dosir Historis & Pra-Periksa Lingkaran",
    zeroFeeBadge: "Biaya $0.00 · Non-Punitif",
    lead: "Periksa @username World atau dompet 0x mana pun di 6 blockchain sebelum patungan atau membayar — riwayat asli, tanda kewaspadaan, batas lingkaran, dan resi terverifikasi.",
    tablistLabel: "Bagian Studio TandaHBS Trust",
    tabs: {
      dossier: "Dosir Historis",
      circle: "Pra-Periksa Lingkaran",
      verifier: "Verifikasi EIP-712",
    },
    searchRegionLabel: "Pencarian reputasi dompet",
    queryLabel: "Alamat dompet 0x atau @username World",
    queryPlaceholder: "@username atau 0x...",
    queryHelp: "Menerima alamat 0x 42 karakter atau @username World lintas 6 jaringan EVM.",
    presetSamAltman: "Periksa @samaltman",
    presetSelf: "Reputasi Saya",
    presetBaseline: "vitalik.eth",
    presetCircle150: "Patungan 2 Kursi $150",
    scanBtnIdle: "Jalankan Pindai",
    scanBtnBusy: "Memindai...",
    errEmptyQuery: "Masukkan alamat dompet 0x atau @username World.",
    errScanUnavailable: "Belum dapat memindai reputasi dompet saat ini.",
    errScanNetwork: "Kendala jaringan saat mengambil data TandaHBS.",
    scoreCardTitle: "Skor Kepercayaan & IK 90%",
    assuranceWord: "Keyakinan",
    bandCardTitle: "Pita Kanonis & Batas Aman",
    humanLabel: "Manusia",
    guestLabel: "Tamu",
    agentLabel: "Agen",
    permit2CardTitle: "Kebersihan Akun & Kestabilan",
    permit2CheckedFallback: "Izin Diperiksa",
    cleanSlateFallback: "Awal Bersih",
    hillChainsWord: "Lebar rantai",
    twoPartHeading: "Pemisahan Skor Dua Bagian",
    twoPartBadge: "Bagian 1 Independen dari TandaBill",
    part1Label: "Bagian 1 · Aktivitas Dompet 6-Rantai",
    part2Label: "Bagian 2 · Penatalayanan Escrow TandaBill",
    multichainHeading: "Telemetri 6-Rantai Tanpa API & Horizon World Chain",
    activeChainsWord: "rantai aktif",
    verifiedTxsWord: "tx terverifikasi",
    cadence480Label: "Horizon Aktivitas World Chain 480",
    horizon1y: "Lebih 1th",
    horizon90_365: "90h–1th",
    horizon30_90: "30h–90h",
    horizon0_30: "30h Terakhir",
    narrativeHeading: "Narasi Historis & Kebersihan Permit2",
    fairnessHeading: "Perlindungan Keadilan",
    protectionsWord: "Perlindungan",
    floorBadgePrefix: "Batas dasar",
    noPaidBoosts: "Tanpa Boost Berbayar",
    nextUnlockPrefix: "Langkah berikutnya",
    cautionHeading: "Indikator Kewaspadaan Aktif",
    copyReceiptBtn: "Salin Resi Tersertifikasi",
    shareDeepLinkBtn: "Bagikan Tautan",
    copiedMsg: "Disalin",
    linkCopiedMsg: "Tautan disalin",
    copyFailedMsg: "Gagal menyalin",
    circleSeatsLabel: "Kursi peserta lingkaran (2–8 alamat atau @username, satu per baris)",
    circleSeatsHelp: "Menilai batas aman kepercayaan kursi terendah, kemandirian kursi, dan rencana bertahap.",
    billTotalLabel: "Total tagihan (USDC)",
    evalCircleIdle: "Evaluasi Kesiapan Lingkaran",
    evalCircleBusy: "Mengevaluasi...",
    startSplitCta: "Mulai Patungan di /create",
    startPrefilledSplitCta: "Isi Patungan di /create",
    shareCircleLinkBtn: "Bagikan Tautan Lingkaran",
    openPublicCompareLabel: "Orakel Web Publik",
    errCircleSeatCount: "Masukkan antara 2 hingga 8 dompet atau @username peserta.",
    errCircleAmount: "Masukkan total tagihan antara 0.01 dan 1,000,000 USDC.",
    errCircleFailed: "Evaluasi lingkaran belum berhasil.",
    errCircleNetwork: "Kendala jaringan saat mengevaluasi daftar lingkaran.",
    circleScoreTitle: "Skor Kesiapan Lingkaran",
    verdictReady: "Siap Dalam Batas Aman",
    verdictMilestone: "Disarankan Pembayaran Bertahap",
    verdictCaution: "Disarankan Tinjauan Waspada",
    independentSeatsTitle: "Kursi Independen",
    weakestLinkTitle: "Batas Kursi Terendah",
    milestonePlanTitle: "Rencana Bertahap",
    seatWord: "Kursi",
    cautionWord: "perhatian",
    clearWord: "Bersih",
    verifierInputLabel: "Amplop JSON EIP-712 TrustAttestation",
    verifyReceiptBtn: "Verifikasi Resi",
    loadCurrentReceiptBtn: "Muat Resi Saat Ini",
    simulateTamperBtn: "Simulasi Uji Ubah Data",
    hintScanFirst: "Pindai dompet di Dosir Historis terlebih dahulu untuk memuat resi.",
    hintLoadedActive: "Resi EIP-712 aktif dimuat dari Dosir Historis.",
    hintVerifiedCanonical: "Ringkasan SHA-256 dan domain EIP-712 cocok dengan JSON kanonis.",
    hintLoadBeforeTamper: "Muat atau tempel amplop atestasi sebelum menjalankan uji ubah data.",
    hintTamperApplied: "score100 diubah tanpa menandatangani ulang digestSha256; ketidakcocokan tampil di bawah.",
    hintInvalidJson: "Input saat ini bukan JSON yang valid; muat amplop bersih terlebih dahulu.",
    validReceiptLabel: "Resi EIP-712 Otentik Terverifikasi",
    tamperedReceiptLabel: "Perubahan Data atau Ketidakcocokan Ringkasan Terdeteksi",
    invalidReceiptLabel: "Resi Tidak Valid",
    expiredWord: "Kedaluwarsa",
    subjectLabel: "Subjek",
    bandScoreLabel: "Pita / Skor",
    digestMatchLabel: "Kecocokan ringkasan",
    matchWord: "Cocok",
    mismatchWord: "Tidak cocok",
    chainsDecodedLabel: "Rantai terdekode",
    cautionsDecodedLabel: "Catatan terdekode",
    noneWord: "Tidak ada",
    reasonsLabel: "Alasan",
    privacyShieldBadge: "Saldo Privat · Batas Aman Terverifikasi",
    modeSimpleBtn: "Tampilan Ringkas",
    modeTechnicalBtn: "Bukti & Detail Teknis",
    technicalSummaryLabel: "Rincian Dua Bagian, Telemetri 6 Jaringan & Bukti Teknis",
    ceremonyExpress: "Ekspres 1 Ketukan (< $100 · biaya $0.00)",
    ceremonyGuided: "Konfirmasi Terpandu ($100-$499 · biaya $0.00)",
    ceremonyMacro: "Perlindungan Bertahap ($500+ · biaya $0.00)",
    exactSharesPrefix: "Bagian USDC presisi",
    zeroDriftSuffix: "selisih 0¢",
    accountFallbackPrefix: "Akun",
    scanningStatusMsg: "Memindai reputasi dompet",
    evaluatingCircleStatusMsg: "Mengevaluasi kesiapan lingkaran",
  },
};

const TAB_ORDER: ReadonlyArray<StudioTabId> = ["dossier", "circle", "verifier"];
const AMOUNT_PRESETS: ReadonlyArray<string> = ["50", "150", "300", "1000"];

type DossierStandingResponse = {
  address: string;
  worldHandle?: string | null;
  verified?: boolean;
  founderExcluded?: boolean;
  band: {
    id: string;
    label: string;
    humanCapUsdc: number;
    guestCapUsdc: number;
    hbaCapUsdc: number;
    effectiveCapUsdc?: number;
    standaloneCapUsdc?: number;
  };
  trustScore?: {
    score100: number;
    assurance01?: number;
    ci90Halfwidth?: number;
    classification: string;
    classificationLabel: string;
  };
  twoPartScore?: TwoPartTrustResult["twoPartScore"];
  multichainScan?: TwoPartTrustResult["multichainScan"];
  historicInsights?: HistoricInsightsResult;
  fairnessAudit?: FairnessAuditResult;
  trustAttestation?: TrustAttestationEnvelope;
  cautionIndicators?: Array<{
    id: string;
    severity: string;
    label: string;
    detail: string;
  }>;
  quota?: {
    dailyLimit: number;
    used24h: number;
    remaining24h: number;
    selfLookupExempt: boolean;
  };
  nextSteps?: string[];
  error?: string;
};

const VITALIK_CAUTION_ADDRESS = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";

const EMPTY_TRUST_PROMPT: Record<TrustLocale, string> = {
  en: "Enter any World @username or 0x wallet above — or tap @samaltman or vitalik.eth — to run a free 6-chain trust scan.",
  es: "Ingresa cualquier @usuario de World o cartera 0x arriba — o toca @samaltman o vitalik.eth — para escanear gratis en 6 redes.",
  pt: "Digite qualquer @usuário World ou carteira 0x acima — ou toque em @samaltman ou vitalik.eth — para escanear grátis em 6 redes.",
  id: "Masukkan @username World ou dompet 0x di atas — ou ketuk @samaltman atau vitalik.eth — untuk pindai gratis di 6 jaringan.",
};

const EXAMPLE_WALLETS = [
  "0x1111111111111111111111111111111111111111",
  "0x2222222222222222222222222222222222222222",
].join("\n");

const STUDIO_CACHE_TTL_MS = 60_000;

function formatCeremonyLabel(
  tier: CircleReadinessEvaluation["ceremonyTier"] | undefined,
  ui: TrustUiStrings,
): string {
  if (tier === "express_1tap_under_100") return ui.ceremonyExpress;
  if (tier === "macro_milestone_escrow_500_plus") return ui.ceremonyMacro;
  return ui.ceremonyGuided;
}

function formatVerdictLabel(
  verdict: CircleReadinessEvaluation["readinessVerdict"],
  ui: TrustUiStrings,
): string {
  if (verdict === "ready_within_comfort") return ui.verdictReady;
  if (verdict === "milestone_split_recommended") return ui.verdictMilestone;
  return ui.verdictCaution;
}

function verdictBadgeClasses(verdict: CircleReadinessEvaluation["readinessVerdict"]): string {
  if (verdict === "ready_within_comfort") {
    return "border-emerald-500/40 bg-emerald-500/15 text-emerald-400";
  }
  if (verdict === "milestone_split_recommended") {
    return "border-sky-500/40 bg-sky-500/15 text-sky-500";
  }
  return "border-amber-500/40 bg-amber-500/15 text-amber-400";
}

async function writeClipboardText(serialized: string): Promise<boolean> {
  try {
    if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(serialized);
      return true;
    }
  } catch {
    /* fall through to legacy textarea copy */
  }
  if (typeof document === "undefined") return false;
  const prev = document.activeElement as HTMLElement | null;
  const field = document.createElement("textarea");
  field.value = serialized;
  field.setAttribute("readonly", "");
  field.style.cssText = "position:fixed;top:0;left:0;opacity:0";
  document.body.append(field);
  field.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {
    ok = false;
  } finally {
    field.remove();
    prev?.focus({ preventScroll: true });
  }
  return ok;
}

export function TrustDossierStudio({
  viewerAddress = null,
  viewerUsername = null,
  initialLang = "en",
  initialTab = "dossier",
  initialQuery: initialQueryProp = null,
  initialWallets = null,
  initialAmount = null,
}: TrustDossierStudioProps) {
  const viewerDefaultQuery = useMemo(() => {
    if (viewerUsername && viewerUsername.trim()) {
      return viewerUsername.startsWith("@") ? viewerUsername : `@${viewerUsername}`;
    }
    if (viewerAddress && /^0x[a-fA-F0-9]{40}$/.test(viewerAddress)) {
      return viewerAddress;
    }
    return "";
  }, [viewerAddress, viewerUsername]);

  const resolvedInitialQuery = useMemo(() => {
    if (initialQueryProp && initialQueryProp.trim()) return initialQueryProp.trim();
    return viewerDefaultQuery;
  }, [initialQueryProp, viewerDefaultQuery]);

  const [activeLang, setActiveLang] = useState<TrustLocale>(initialLang);
  const ui = TRUST_UI[activeLang];

  const [activeTab, setActiveTab] = useState<StudioTabId>(initialTab);
  const [technicalMode, setTechnicalMode] = useState<boolean>(false);
  const tabRefs = useRef<Partial<Record<StudioTabId, HTMLButtonElement | null>>>({});

  // Tab 1: Historic Dossier state
  const [dossierQuery, setDossierQuery] = useState<string>(resolvedInitialQuery);
  const [dossier, setDossier] = useState<DossierStandingResponse | null>(null);
  const [dossierLoading, setDossierLoading] = useState<boolean>(false);
  const [dossierError, setDossierError] = useState<string | null>(null);

  // Live region statuses kept outside buttons (Modern Web Guidance copy-button & skeleton)
  const [copyStatus, setCopyStatus] = useState<string>("");
  const [shareDossierStatus, setShareDossierStatus] = useState<string>("");
  const [shareCircleStatus, setShareCircleStatus] = useState<string>("");
  const [busyStatusMsg, setBusyStatusMsg] = useState<string>("");
  const timersRef = useRef<
    Record<"copy" | "shareDossier" | "shareCircle", ReturnType<typeof setTimeout> | null>
  >({
    copy: null,
    shareDossier: null,
    shareCircle: null,
  });
  const lastAnnouncedMsgRef = useRef<string>("");
  const lastBusyMsgRef = useRef<string>("");
  const dossierCacheRef = useRef<Map<string, { body: DossierStandingResponse; atMs: number }>>(
    new Map(),
  );
  const circleCacheRef = useRef<Map<string, { body: CircleReadinessEvaluation; atMs: number }>>(
    new Map(),
  );

  // Tab 2: Circle Pre-Check state
  const [circleWalletsText, setCircleWalletsText] = useState<string>(() => {
    if (initialWallets && initialWallets.trim()) return initialWallets.trim();
    if (viewerAddress && /^0x[a-fA-F0-9]{40}$/.test(viewerAddress)) {
      return `${viewerAddress}\n0x2222222222222222222222222222222222222222`;
    }
    return EXAMPLE_WALLETS;
  });
  const [billTotalUsdc, setBillTotalUsdc] = useState<string>(
    initialAmount && initialAmount.trim() ? initialAmount.trim() : "150",
  );
  const [circleResult, setCircleResult] = useState<CircleReadinessEvaluation | null>(null);
  const [circleLoading, setCircleLoading] = useState<boolean>(false);
  const [circleError, setCircleError] = useState<string | null>(null);

  // Tab 3: Receipt Verifier state
  const [verifierJson, setVerifierJson] = useState<string>("");
  const [verification, setVerification] = useState<AttestationVerificationResult | null>(null);
  const [verifierHint, setVerifierHint] = useState<string>("");

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      if (timers.copy) clearTimeout(timers.copy);
      if (timers.shareDossier) clearTimeout(timers.shareDossier);
      if (timers.shareCircle) clearTimeout(timers.shareCircle);
    };
  }, []);

  const announceBusy = useCallback((baseText: string) => {
    if (!baseText) {
      setBusyStatusMsg("");
      return;
    }
    let nextMsg = baseText;
    if (nextMsg === lastBusyMsgRef.current) nextMsg += "\u00A0";
    lastBusyMsgRef.current = nextMsg;
    setBusyStatusMsg(nextMsg);
  }, []);

  const syncRelativeUrl = useCallback(
    (nextLang: TrustLocale, nextTab: StudioTabId, nextQuery: string) => {
      if (typeof window === "undefined") return;
      try {
        const params = new URLSearchParams();
        if (nextTab !== "dossier") params.set("tab", nextTab);
        const trimmedQ = nextQuery.trim();
        if (trimmedQ && nextTab === "dossier") params.set("q", trimmedQ);
        if (nextLang !== "en") params.set("lang", nextLang);
        const qs = params.toString();
        const rel = qs ? `/trust?${qs}` : "/trust";
        window.history.replaceState(null, "", rel);
      } catch {
        /* ignore restricted history contexts */
      }
    },
    [],
  );

  const announceFeedback = useCallback(
    (
      baseText: string,
      setter: (val: string) => void,
      timerKey: "copy" | "shareDossier" | "shareCircle",
    ) => {
      const existing = timersRef.current[timerKey];
      if (existing) clearTimeout(existing);
      let msg = baseText;
      if (msg === lastAnnouncedMsgRef.current) msg += "\u00A0";
      lastAnnouncedMsgRef.current = msg;
      setter(msg);
      timersRef.current[timerKey] = setTimeout(() => setter(""), 2000);
    },
    [],
  );

  const fetchDossier = useCallback(
    async (queryText: string, langForErrors: TrustLocale) => {
      const localUi = TRUST_UI[langForErrors];
      const trimmed = queryText.trim();
      if (!trimmed) {
        setDossierError(localUi.errEmptyQuery);
        return;
      }
      const cacheKey = trimmed.toLowerCase();
      const cached = dossierCacheRef.current.get(cacheKey);
      if (cached && Date.now() - cached.atMs < STUDIO_CACHE_TTL_MS) {
        setDossierError(null);
        setDossier(cached.body);
        return;
      }
      setDossierLoading(true);
      setDossierError(null);
      announceBusy(localUi.scanningStatusMsg);
      try {
        const res = await fetch(`/api/hbs-standing?q=${encodeURIComponent(trimmed)}`, {
          cache: "no-store",
        });
        const json = (await res.json()) as DossierStandingResponse;
        if (!res.ok) {
          setDossierError(json.error ?? localUi.errScanUnavailable);
          return;
        }
        dossierCacheRef.current.set(cacheKey, { body: json, atMs: Date.now() });
        setDossier(json);
      } catch {
        setDossierError(localUi.errScanNetwork);
      } finally {
        setDossierLoading(false);
        announceBusy("");
      }
    },
    [announceBusy],
  );

  const evaluateCircleRoster = useCallback(
    async (walletsText: string, amountText: string, langForErrors: TrustLocale) => {
      const localUi = TRUST_UI[langForErrors];
      const seats = walletsText
        .split(/[\n,;]+/)
        .map((s) => s.trim())
        .filter(Boolean);
      const cleanAmount = amountText.trim().replace(/^\$/, "").replace(/,/g, "");
      const total = Number(cleanAmount);
      if (seats.length < 2 || seats.length > 8) {
        setCircleError(localUi.errCircleSeatCount);
        return;
      }
      if (!/^\d+(?:\.\d+)?$/.test(cleanAmount) || !Number.isFinite(total) || total <= 0 || total > 1_000_000) {
        setCircleError(localUi.errCircleAmount);
        return;
      }
      const cacheKey = `${seats.map((s) => s.toLowerCase()).join(",")}|${cleanAmount}`;
      const cached = circleCacheRef.current.get(cacheKey);
      if (cached && Date.now() - cached.atMs < STUDIO_CACHE_TTL_MS) {
        setCircleError(null);
        setCircleResult(cached.body);
        return;
      }
      setCircleLoading(true);
      setCircleError(null);
      announceBusy(localUi.evaluatingCircleStatusMsg);
      try {
        const res = await fetch("/api/trust-circle", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ wallets: seats, billTotalUsdc: cleanAmount }),
        });
        const json = (await res.json()) as CircleReadinessEvaluation & { error?: string };
        if (!res.ok) {
          setCircleError(json.error ?? localUi.errCircleFailed);
          return;
        }
        circleCacheRef.current.set(cacheKey, { body: json, atMs: Date.now() });
        setCircleResult(json);
      } catch {
        setCircleError(localUi.errCircleNetwork);
      } finally {
        setCircleLoading(false);
        announceBusy("");
      }
    },
    [announceBusy],
  );

  useEffect(() => {
    if (!resolvedInitialQuery) {
      setDossier(null);
      setDossierLoading(false);
      setDossierError(null);
      return;
    }
    void fetchDossier(resolvedInitialQuery, initialLang);
  }, [fetchDossier, initialLang, resolvedInitialQuery]);

  useEffect(() => {
    if (initialTab === "circle" && initialWallets && initialWallets.trim()) {
      void evaluateCircleRoster(
        initialWallets,
        initialAmount && initialAmount.trim() ? initialAmount : "150",
        initialLang,
      );
    }
  }, [evaluateCircleRoster, initialAmount, initialLang, initialTab, initialWallets]);

  function handleSelectLanguage(nextLang: TrustLocale) {
    setActiveLang(nextLang);
    syncRelativeUrl(nextLang, activeTab, dossierQuery);
  }

  function activateTab(tabId: StudioTabId, moveFocus: boolean) {
    setActiveTab(tabId);
    syncRelativeUrl(activeLang, tabId, dossierQuery);
    const btn = tabRefs.current[tabId];
    if (btn) {
      if (moveFocus) btn.focus();
      if (typeof btn.scrollIntoView === "function") {
        btn.scrollIntoView({ block: "nearest", inline: "nearest" });
      }
    }
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, idx: number) {
    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TAB_ORDER.length;
    else if (e.key === "ArrowLeft") nextIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TAB_ORDER.length - 1;

    if (nextIdx !== null) {
      e.preventDefault();
      activateTab(TAB_ORDER[nextIdx], true);
    }
  }

  async function handleCopyReceipt() {
    if (!dossier?.trustAttestation) return;
    const serialized = JSON.stringify(dossier.trustAttestation, null, 2);
    const ok = await writeClipboardText(serialized);
    announceFeedback(ok ? ui.copiedMsg : ui.copyFailedMsg, setCopyStatus, "copy");
  }

  async function handleShareDossierLink() {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://app.tandabill.world";
    const subjectToken =
      dossier?.worldHandle ??
      (dossierQuery.trim() || dossier?.address || resolvedInitialQuery);
    const params = new URLSearchParams();
    params.set("q", subjectToken);
    if (activeLang !== "en") params.set("lang", activeLang);
    const url = `${origin}/trust?${params.toString()}`;
    const ok = await writeClipboardText(url);
    announceFeedback(
      ok ? ui.linkCopiedMsg : ui.copyFailedMsg,
      setShareDossierStatus,
      "shareDossier",
    );
  }

  async function handleShareCircleLink() {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://app.tandabill.world";
    const seats = circleWalletsText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    const params = new URLSearchParams();
    params.set("tab", "circle");
    if (seats.length > 0) params.set("wallets", seats.join(","));
    const cleanAmt = billTotalUsdc.trim();
    if (/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(cleanAmt)) {
      params.set("amount", cleanAmt);
    }
    if (activeLang !== "en") params.set("lang", activeLang);
    const url = `${origin}/trust?${params.toString()}`;
    const ok = await writeClipboardText(url);
    announceFeedback(
      ok ? ui.linkCopiedMsg : ui.copyFailedMsg,
      setShareCircleStatus,
      "shareCircle",
    );
  }

  function handlePresetInspect(targetQuery: string) {
    setDossierQuery(targetQuery);
    setDossierError(null);
    syncRelativeUrl(activeLang, "dossier", targetQuery);
    void fetchDossier(targetQuery, activeLang);
  }

  function handlePresetCircleJump() {
    const defaultPair =
      viewerAddress && /^0x[a-fA-F0-9]{40}$/.test(viewerAddress)
        ? `${viewerAddress}\n@samaltman`
        : EXAMPLE_WALLETS;
    setCircleWalletsText(defaultPair);
    setBillTotalUsdc("150");
    setCircleError(null);
    activateTab("circle", false);
    void evaluateCircleRoster(defaultPair, "150", activeLang);
  }

  function handleLoadCurrentReceipt() {
    if (!dossier?.trustAttestation) {
      setVerifierHint(ui.hintScanFirst);
      return;
    }
    const raw = JSON.stringify(dossier.trustAttestation, null, 2);
    setVerifierJson(raw);
    setVerification(verifyTrustAttestationClient(raw));
    setVerifierHint(ui.hintLoadedActive);
  }

  function handleVerifyReceipt() {
    setVerification(verifyTrustAttestationClient(verifierJson));
    setVerifierHint(ui.hintVerifiedCanonical);
  }

  function handleSimulateTamper() {
    const sourceText =
      verifierJson.trim() ||
      (dossier?.trustAttestation ? JSON.stringify(dossier.trustAttestation, null, 2) : "");
    if (!sourceText) {
      setVerifierHint(ui.hintLoadBeforeTamper);
      return;
    }
    try {
      const cloned = JSON.parse(sourceText) as Record<string, unknown>;
      const td =
        (cloned.typedData as Record<string, unknown> | undefined) ??
        (cloned.typed_data as Record<string, unknown> | undefined);
      const msg = td?.message as Record<string, unknown> | undefined;
      if (msg) {
        const cur = typeof msg.score100 === "number" ? msg.score100 : 50;
        msg.score100 = cur === 99 ? 98 : 99;
      } else {
        cloned.tamperedField = "modified_score";
      }
      const nextRaw = JSON.stringify(cloned, null, 2);
      setVerifierJson(nextRaw);
      setVerification(verifyTrustAttestationClient(nextRaw));
      setVerifierHint(ui.hintTamperApplied);
    } catch {
      setVerifierHint(ui.hintInvalidJson);
    }
  }

  // Wave U4.5b item 1: a vetoed (quarantined) seat in the circle roster blocks
  // the prefilled split CTA until the wallet is removed.
  const circleVetoed = Boolean(
    circleResult?.seats.some((seat) => seat.vetoZero || seat.score100 === 0),
  );

  const createSplitHref = useMemo(() => {
    if (!circleResult || circleResult.seats.length === 0) return "/create";
    const viewerLower = (viewerAddress ?? "").toLowerCase();
    const counterpartySeat =
      circleResult.seats.find((s) => s.address.toLowerCase() !== viewerLower) ??
      circleResult.seats[1] ??
      circleResult.seats[0];
    if (!counterpartySeat) return "/create";
    const toToken =
      counterpartySeat.worldHandle && /^@[a-z0-9_.-]{1,32}$/i.test(counterpartySeat.worldHandle)
        ? counterpartySeat.worldHandle
        : counterpartySeat.address;
    const exactFirstTranche =
      circleResult.milestoneTranchesUsdc?.[0] ?? circleResult.suggestedMilestoneUsdc.toFixed(2);
    const cleanAmountStr = exactFirstTranche.replace(/\.00$/, "");
    const params = new URLSearchParams();
    if (Number(cleanAmountStr) > 0) {
      params.set("amount", cleanAmountStr);
    }
    if (toToken) {
      params.set("to", toToken);
    }
    const qs = params.toString();
    return qs ? `/create?${qs}` : "/create";
  }, [circleResult, viewerAddress]);

  const publicCompareHref = useMemo(() => {
    const seats = circleWalletsText
      .split(/[\n,;]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 8);
    const params = new URLSearchParams();
    if (seats.length >= 2) params.set("wallets", seats.join(","));
    const cleanAmt = billTotalUsdc.trim();
    if (/^(?:0|[1-9]\d*)(?:\.\d{1,2})?$/.test(cleanAmt)) params.set("amount", cleanAmt);
    if (activeLang !== "en") params.set("lang", activeLang);
    const qs = params.toString();
    return qs
      ? `https://fluxnimbusai.com/tandabill/trust/compare/?${qs}`
      : "https://fluxnimbusai.com/tandabill/trust/compare/";
  }, [activeLang, billTotalUsdc, circleWalletsText]);

  const scoreValue = dossier?.trustScore?.score100 ?? null;
  const ciHalfwidth = dossier?.trustScore?.ci90Halfwidth ?? null;
  const assurancePct =
    dossier?.trustScore?.assurance01 !== undefined
      ? Math.round(dossier.trustScore.assurance01 * 100)
      : null;
  const clampedScorePct =
    scoreValue !== null ? Math.max(0, Math.min(100, Math.round(scoreValue))) : 0;
  // Wave U1 (#415, Card D1): registry veto — a resolved score of 0 is
  // "Quarantined · Registry Veto ($0 Cap)"; the score, classification and
  // cap trio must not imply spend access at zero.
  const vetoZero = scoreValue === 0;

  const hasViewerIdentity = Boolean(
    (viewerUsername && viewerUsername.trim()) ||
      (viewerAddress && /^0x[a-fA-F0-9]{40}$/.test(viewerAddress)),
  );

  return (
    <div
      lang={activeLang}
      className="flex w-full max-w-2xl flex-col gap-4"
      data-testid="trust-dossier-studio"
    >
      <p
        role="status"
        aria-live="polite"
        data-testid="trust-loading-status"
        className="sr-only"
      >
        {busyStatusMsg}
      </p>

      <section className="shield-rim rounded-2xl p-4" aria-label={ui.overviewRegionLabel}>
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="text-micro font-semibold uppercase tracking-wider text-sky-500">
              {ui.kicker}
            </p>
            <h1 className="text-title font-bold text-foreground">{ui.heading}</h1>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="rounded-full border border-card-edge bg-surface-2 px-3 py-1 text-micro font-semibold text-sky-500">
              {ui.zeroFeeBadge}
            </span>
            <span
              data-testid="trust-privacy-shield-badge"
              className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1 text-micro font-semibold text-emerald-400"
            >
              {ui.privacyShieldBadge}
            </span>
          </div>
        </div>
        <p className="mt-1.5 text-body text-slate-400">{ui.lead}</p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div
            role="group"
            aria-label={ui.langSwitcherLabel}
            data-testid="trust-lang-switcher"
            className="flex flex-wrap items-center gap-1.5"
          >
            {VALID_LOCALES.map((loc) => {
              const active = activeLang === loc;
              return (
                <button
                  key={loc}
                  type="button"
                  data-testid={`trust-lang-${loc}`}
                  aria-pressed={active}
                  onClick={() => handleSelectLanguage(loc)}
                  className={`min-h-[44px] min-w-[44px] rounded-xl border px-3 py-1.5 text-xs font-bold uppercase tracking-wider transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    active
                      ? "border-sky-500 bg-sky-500/15 text-sky-500"
                      : "border-line bg-surface-2 text-slate-400 hover:text-foreground"
                  }`}
                >
                  {loc.toUpperCase()}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            data-testid="trust-mode-toggle"
            aria-pressed={technicalMode}
            onClick={() => setTechnicalMode((prev) => !prev)}
            className={`min-h-[48px] rounded-xl border px-3.5 py-2 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
              technicalMode
                ? "border-sky-500 bg-sky-500/15 text-sky-500"
                : "border-line bg-surface-2 text-foreground hover:border-sky-500/40"
            }`}
          >
            {technicalMode ? ui.modeTechnicalBtn : ui.modeSimpleBtn}
          </button>
        </div>
      </section>

      {/* Accessible WAI-ARIA Tablist: single-row scroller + non-color underline (Modern Web Guidance) */}
      <div
        role="tablist"
        aria-label={ui.tablistLabel}
        className="flex overflow-x-auto border-b border-line"
      >
        {TAB_ORDER.map((tabId, idx) => {
          const selected = activeTab === tabId;
          return (
            <button
              key={tabId}
              ref={(el) => {
                tabRefs.current[tabId] = el;
              }}
              type="button"
              role="tab"
              id={`trust-tab-${tabId}`}
              data-testid={`trust-tab-${tabId}`}
              aria-selected={selected}
              tabIndex={selected ? 0 : -1}
              onClick={() => activateTab(tabId, false)}
              onKeyDown={(e) => handleTabKeyDown(e, idx)}
              className={`relative min-h-[44px] min-w-0 flex-1 px-2 py-2 text-center text-xs sm:text-body font-semibold leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                selected
                  ? "text-sky-500 after:absolute after:inset-x-1.5 after:bottom-0 after:border-b-[3px] after:border-sky-500"
                  : "text-slate-400 hover:text-foreground"
              }`}
            >
              {ui.tabs[tabId]}
            </button>
          );
        })}
      </div>

      {/* Tab 1: Historic Dossier */}
      <section
        role="tabpanel"
        id="trust-panel-dossier"
        data-testid="trust-panel-dossier"
        aria-labelledby="trust-tab-dossier"
        hidden={activeTab !== "dossier"}
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
      >
        <div role="search" aria-label={ui.searchRegionLabel}>
          <form
            action="/trust"
            method="get"
            className="flex flex-col gap-2 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              syncRelativeUrl(activeLang, "dossier", dossierQuery);
              void fetchDossier(dossierQuery, activeLang);
            }}
          >
            <div className="flex-1">
              <label
                htmlFor="trust-dossier-query"
                className="block text-label font-semibold text-foreground"
              >
                {ui.queryLabel}
              </label>
              <p id="trust-dossier-help" className="mt-0.5 text-micro text-slate-400">
                {ui.queryHelp}
              </p>
              <input
                id="trust-dossier-query"
                name="q"
                data-testid="trust-dossier-input"
                type="text"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="search"
                aria-invalid={dossierError ? "true" : undefined}
                aria-describedby={
                  dossierError ? "trust-dossier-help trust-dossier-error" : "trust-dossier-help"
                }
                value={dossierQuery}
                onChange={(e) => {
                  setDossierQuery(e.target.value);
                  if (dossierError) setDossierError(null);
                }}
                placeholder={ui.queryPlaceholder}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-body text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              />
            </div>
            <button
              type="submit"
              data-testid="trust-dossier-submit"
              disabled={dossierLoading}
              className="min-h-[48px] rounded-xl border border-card-edge bg-surface-2 px-4 py-2 text-body font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-60"
            >
              {dossierLoading ? ui.scanBtnBusy : ui.scanBtnIdle}
            </button>
          </form>
        </div>

        <div className="flex flex-wrap gap-1.5" data-testid="trust-quick-presets">
          <button
            type="button"
            data-testid="trust-preset-samaltman"
            onClick={() => handlePresetInspect("@samaltman")}
            className="min-h-[44px] rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-foreground hover:border-sky-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {ui.presetSamAltman}
          </button>
          <button
            type="button"
            data-testid="trust-preset-baseline"
            onClick={() =>
              handlePresetInspect(hasViewerIdentity ? viewerDefaultQuery : VITALIK_CAUTION_ADDRESS)
            }
            className="min-h-[44px] rounded-xl border border-line bg-surface-2 px-3 py-1.5 text-xs font-semibold text-foreground hover:border-sky-500/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {hasViewerIdentity ? ui.presetSelf : ui.presetBaseline}
          </button>
          <button
            type="button"
            data-testid="trust-preset-circle"
            onClick={handlePresetCircleJump}
            className="min-h-[44px] rounded-xl border border-card-edge bg-surface-2 px-3 py-1.5 text-xs font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {ui.presetCircle150}
          </button>
        </div>

        {dossierError ? (
          <div
            id="trust-dossier-error"
            role="alert"
            data-testid="trust-dossier-error"
            className="rounded-xl border border-action-edge bg-surface-2 p-3 text-body text-rose-500"
          >
            {dossierError}
          </div>
        ) : null}

        {!dossier && !dossierLoading && !dossierError ? (
          <div
            data-testid="trust-empty-prompt"
            className="rounded-xl border border-line bg-surface-2 p-3.5 text-body text-slate-300"
          >
            {EMPTY_TRUST_PROMPT[activeLang]}
          </div>
        ) : null}

        {dossier ? (
          <div
            className="flex flex-col gap-3"
            data-testid="trust-dossier-results"
            aria-busy={dossierLoading ? "true" : undefined}
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase tracking-wider text-slate-400">
                  {ui.scoreCardTitle}
                </p>
                <p className={`mt-1 text-display font-bold money ${vetoZero ? "text-rose-400" : "text-sky-500"}`}>
                  {scoreValue ?? "--"}
                  <span className="text-body font-normal text-slate-400">
                    {ciHalfwidth !== null ? ` ± ${ciHalfwidth.toFixed(1)}` : ""}
                  </span>
                </p>
                <div
                  aria-hidden="true"
                  className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface"
                >
                  <div
                    className={`h-full rounded-full transition-all ${vetoZero ? "bg-rose-500" : "bg-sky-500"}`}
                    style={{ width: `${clampedScorePct}%` }}
                  />
                </div>
                <p className="mt-1 text-label text-slate-400">
                  {vetoZero
                    ? "Quarantined ($0 Cap)"
                    : (dossier.trustScore?.classificationLabel ?? "Baseline")}
                  {assurancePct !== null ? ` · ${ui.assuranceWord} ${assurancePct}%` : ""}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase tracking-wider text-slate-400">
                  {ui.bandCardTitle}
                </p>
                <p className="mt-1 text-title font-bold text-foreground">
                  {dossier.band.id} · {dossier.band.label}
                </p>
                <p className="text-label text-slate-400 money">
                  {vetoZero ? (
                    <span data-testid="trust-quarantine-cap">
                      Blocked $0 Cap
                    </span>
                  ) : (
                    <>
                      {ui.humanLabel} ${dossier.band.humanCapUsdc.toLocaleString("en-US")} ·{" "}
                      {ui.guestLabel} ${dossier.band.guestCapUsdc.toLocaleString("en-US")} ·{" "}
                      {ui.agentLabel} ${dossier.band.hbaCapUsdc.toLocaleString("en-US")}
                    </>
                  )}
                </p>
              </div>

              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase tracking-wider text-slate-400">
                  {ui.permit2CardTitle}
                </p>
                <p className="mt-1 text-body font-semibold text-foreground">
                  {dossier.historicInsights?.permit2Hygiene.label ?? ui.permit2CheckedFallback}
                </p>
                <p className="text-label text-slate-400">
                  {dossier.historicInsights?.archetypeLabel ?? ui.cleanSlateFallback} ·{" "}
                  {ui.hillChainsWord} {dossier.historicInsights?.hillEffectiveChains ?? 0}
                </p>
              </div>
            </div>

            {dossier.cautionIndicators && dossier.cautionIndicators.length > 0 ? (
              <div className="rounded-xl border border-amber-500/40 bg-surface-2 p-3">
                <h2 className="text-body font-bold text-amber-400">{ui.cautionHeading}</h2>
                <ul className="mt-1.5 flex flex-col gap-1.5">
                  {dossier.cautionIndicators.map((c) => (
                    <li key={c.id} className="text-label text-slate-400">
                      <span className="font-semibold text-amber-400">
                        {c.label} ({c.severity}):{" "}
                      </span>
                      {c.detail}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {dossier.fairnessAudit ? (
              <div
                className="rounded-xl border border-line bg-surface-2 p-3"
                data-testid="trust-fairness-ledger"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-body font-bold text-foreground">
                    {ui.fairnessHeading} ({dossier.fairnessAudit.activeProtections.length}{" "}
                    {ui.protectionsWord})
                  </h2>
                  <span className="text-micro text-emerald-400">
                    {ui.floorBadgePrefix} {dossier.fairnessAudit.dignityFloorScore}/100 ·{" "}
                    {ui.noPaidBoosts}
                  </span>
                </div>
                <p className="mt-1 text-label text-sky-500">
                  {ui.nextUnlockPrefix} ({dossier.fairnessAudit.nextBandUnlock.nextBandId}):{" "}
                  {dossier.fairnessAudit.nextBandUnlock.summary}
                </p>
                {technicalMode ? (
                  <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {dossier.fairnessAudit.activeProtections.map((prot) => (
                      <li
                        key={prot.id}
                        className="rounded-lg border border-line bg-surface p-2 text-label text-slate-400"
                      >
                        <span className="font-semibold text-foreground">{prot.label}: </span>
                        {prot.detail}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}

            {(dossier.twoPartScore ||
              dossier.multichainScan ||
              dossier.historicInsights) ? (
              <details
                open={technicalMode}
                data-testid="trust-technical-disclosure"
                onToggle={(e) => setTechnicalMode((e.currentTarget as HTMLDetailsElement).open)}
                className="rounded-xl border border-line bg-surface-2 px-3.5 py-2"
              >
                <summary className="flex min-h-[48px] cursor-pointer list-none items-center justify-between gap-2 text-label font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500">
                  <span>{ui.technicalSummaryLabel}</span>
                  <span aria-hidden="true">{technicalMode ? "−" : "+"}</span>
                </summary>

                <div className="mt-3 flex flex-col gap-3 pb-1">
                  {dossier.twoPartScore ? (
                    <div
                      className="rounded-xl border border-line bg-surface p-3"
                      data-testid="trust-two-part-breakdown"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-body font-bold text-foreground">{ui.twoPartHeading}</p>
                        <span className="text-micro font-semibold text-sky-500">
                          {ui.twoPartBadge}
                        </span>
                      </div>
                      <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <div className="rounded-lg border border-line bg-surface-2 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-label font-semibold text-foreground">
                              {ui.part1Label}
                            </span>
                            <span className="text-body font-bold text-sky-500 money">
                              {dossier.twoPartScore.part1WalletUsage.score100}/100
                            </span>
                          </div>
                          <div
                            aria-hidden="true"
                            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface"
                          >
                            <div
                              className="h-full rounded-full bg-sky-500"
                              style={{
                                width: `${Math.max(
                                  0,
                                  Math.min(100, dossier.twoPartScore.part1WalletUsage.score100),
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                        <div className="rounded-lg border border-line bg-surface-2 p-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-label font-semibold text-foreground">
                              {ui.part2Label}
                            </span>
                            <span className="text-body font-bold text-emerald-400 money">
                              {dossier.twoPartScore.part2TandaBillUsage.score100}/100
                            </span>
                          </div>
                          <div
                            aria-hidden="true"
                            className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface"
                          >
                            <div
                              className="h-full rounded-full bg-emerald-400"
                              style={{
                                width: `${Math.max(
                                  0,
                                  Math.min(100, dossier.twoPartScore.part2TandaBillUsage.score100),
                                )}%`,
                              }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  {dossier.multichainScan || dossier.historicInsights?.cadence480?.available ? (
                    <div
                      className="rounded-xl border border-line bg-surface p-3"
                      data-testid="trust-multichain-telemetry"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-body font-bold text-foreground">
                          {ui.multichainHeading}
                        </p>
                        {dossier.multichainScan ? (
                          <span className="text-micro text-slate-400 money">
                            {dossier.multichainScan.chainsActive}/
                            {dossier.multichainScan.chainsScanned} {ui.activeChainsWord} ·{" "}
                            {dossier.multichainScan.totalVerifiedTxs} {ui.verifiedTxsWord}
                          </span>
                        ) : null}
                      </div>

                      {dossier.multichainScan?.networks &&
                      dossier.multichainScan.networks.length > 0 ? (
                        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                          {dossier.multichainScan.networks.map((net) => (
                            <div
                              key={net.key}
                              className={`rounded-lg border px-2.5 py-1.5 text-micro ${
                                net.active
                                  ? "border-sky-500/40 bg-surface-2 text-foreground"
                                  : "border-line bg-surface-2/60 text-slate-400"
                              }`}
                            >
                              <div className="flex items-center justify-between gap-1">
                                <span className="font-semibold truncate">{net.name}</span>
                                <span className="font-mono text-sky-500">
                                  {net.txCount !== null ? `${net.txCount} tx` : "--"}
                                </span>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : null}

                      {dossier.historicInsights?.cadence480?.available ? (
                        <div
                          className="mt-2.5 border-t border-line pt-2"
                          data-testid="trust-cadence480-strip"
                        >
                          <p className="text-micro font-semibold uppercase tracking-wider text-slate-400">
                            {ui.cadence480Label}
                          </p>
                          <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-4 text-micro">
                            <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">
                              <span className="block text-slate-400">{ui.horizon1y}</span>
                              <span className="font-bold text-foreground money">
                                {dossier.historicInsights.cadence480.prior1y} tx
                              </span>
                            </div>
                            <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">
                              <span className="block text-slate-400">{ui.horizon90_365}</span>
                              <span className="font-bold text-foreground money">
                                {dossier.historicInsights.cadence480.window90_365d} tx
                              </span>
                            </div>
                            <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">
                              <span className="block text-slate-400">{ui.horizon30_90}</span>
                              <span className="font-bold text-foreground money">
                                {dossier.historicInsights.cadence480.window30_90d} tx
                              </span>
                            </div>
                            <div className="rounded-lg border border-line bg-surface-2 px-2.5 py-1.5">
                              <span className="block text-slate-400">{ui.horizon0_30}</span>
                              <span className="font-bold text-sky-500 money">
                                {dossier.historicInsights.cadence480.window0_30d} tx
                              </span>
                            </div>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  ) : null}

                  {dossier.historicInsights ? (
                    <div className="rounded-xl border border-line bg-surface p-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-body font-bold text-foreground">{ui.narrativeHeading}</p>
                        <span className="text-micro text-slate-400">
                          {dossier.historicInsights.accountArchitecture} ·{" "}
                          {dossier.historicInsights.steadinessLabel}
                        </span>
                      </div>
                      <p className="mt-1 text-body text-slate-400">
                        {dossier.historicInsights.narrative}
                      </p>
                      <p className="mt-1 text-label text-slate-400">
                        {dossier.historicInsights.permit2Hygiene.detail}
                      </p>
                    </div>
                  ) : null}
                </div>
              </details>
            ) : null}

            {dossier.trustAttestation ? (
              <div className="flex flex-wrap items-center gap-2.5 rounded-xl border border-line bg-surface-2 p-3">
                <span className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="copy-attestation-button"
                    onClick={() => void handleCopyReceipt()}
                    className="min-h-[44px] rounded-xl border border-card-edge bg-surface px-3.5 py-2 text-body font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                  >
                    {ui.copyReceiptBtn}
                  </button>
                  <span
                    role="status"
                    aria-live="polite"
                    data-testid="copy-attestation-status"
                    className="text-label font-semibold text-emerald-400"
                  >
                    {copyStatus}
                  </span>
                </span>

                <span className="inline-flex items-center gap-2">
                  <button
                    type="button"
                    data-testid="share-dossier-link-button"
                    onClick={() => void handleShareDossierLink()}
                    className="min-h-[44px] rounded-xl border border-line bg-surface px-3.5 py-2 text-body font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
                  >
                    {ui.shareDeepLinkBtn}
                  </button>
                  <span
                    role="status"
                    aria-live="polite"
                    data-testid="share-dossier-link-status"
                    className="text-label font-semibold text-emerald-400"
                  >
                    {shareDossierStatus}
                  </span>
                </span>

                {technicalMode ? (
                  <span className="ml-auto text-micro text-slate-400 font-mono">
                    digest {dossier.trustAttestation.digestSha256.slice(0, 14)}…
                  </span>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Tab 2: Circle Pre-Check */}
      <section
        role="tabpanel"
        id="trust-panel-circle"
        data-testid="trust-panel-circle"
        aria-labelledby="trust-tab-circle"
        hidden={activeTab !== "circle"}
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void evaluateCircleRoster(circleWalletsText, billTotalUsdc, activeLang);
          }}
        >
          <div>
            <label
              htmlFor="circle-wallets-input"
              className="block text-label font-semibold text-foreground"
            >
              {ui.circleSeatsLabel}
            </label>
            <p id="circle-wallets-help" className="mt-0.5 text-micro text-slate-400">
              {ui.circleSeatsHelp}
            </p>
            <textarea
              id="circle-wallets-input"
              name="wallets"
              data-testid="circle-wallets-input"
              rows={4}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="none"
              spellCheck={false}
              aria-invalid={circleError ? "true" : undefined}
              aria-describedby={
                circleError ? "circle-wallets-help circle-error" : "circle-wallets-help"
              }
              value={circleWalletsText}
              onChange={(e) => {
                setCircleWalletsText(e.target.value);
                if (circleError) setCircleError(null);
              }}
              className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-body font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
            />
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
            <div className="sm:w-44">
              <label
                htmlFor="circle-bill-total"
                className="block text-label font-semibold text-foreground"
              >
                {ui.billTotalLabel}
              </label>
              <input
                id="circle-bill-total"
                name="amount"
                data-testid="circle-bill-total-input"
                type="text"
                inputMode="decimal"
                pattern="^(?:0|[1-9]\d*)(?:\.\d{1,2})?$"
                autoComplete="off"
                enterKeyHint="done"
                value={billTotalUsdc}
                onChange={(e) => {
                  setBillTotalUsdc(e.target.value);
                  if (circleError) setCircleError(null);
                }}
                className="mt-1 min-h-[44px] w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-body text-foreground money focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              />
            </div>

            <div className="flex flex-wrap gap-1.5" role="group" aria-label={ui.billTotalLabel}>
              {AMOUNT_PRESETS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  data-testid={`circle-amount-preset-${amt}`}
                  onClick={() => {
                    setBillTotalUsdc(amt);
                    if (circleError) setCircleError(null);
                  }}
                  className={`min-h-[44px] rounded-xl border px-3 py-1.5 text-xs font-semibold money focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 ${
                    billTotalUsdc.trim() === amt
                      ? "border-sky-500 bg-sky-500/15 text-sky-500"
                      : "border-line bg-surface-2 text-slate-400 hover:text-foreground"
                  }`}
                >
                  ${Number(amt).toLocaleString("en-US")}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="submit"
              data-testid="circle-evaluate-button"
              disabled={circleLoading}
              className="min-h-[48px] rounded-xl border border-card-edge bg-surface-2 px-4 py-2 text-body font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 disabled:opacity-60"
            >
              {circleLoading ? ui.evalCircleBusy : ui.evalCircleIdle}
            </button>

            {/* U4 dispatch law: a registry-vetoed (score 0) wallet gets no
                split CTA — do not imply spend access at zero.
                Wave U4.5b item 1: a quarantined seat in the CIRCLE ROSTER also
                disables the prefilled split until the wallet is removed. */}
            {!vetoZero && !circleVetoed && (
              <Link
                href={createSplitHref}
                data-cta
                data-testid="circle-create-cta"
                className="inline-flex min-h-[48px] items-center justify-center rounded-xl px-4 py-2 text-body font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                {circleResult ? ui.startPrefilledSplitCta : ui.startSplitCta}
              </Link>
            )}

            {circleVetoed && (
              <p className="text-label font-semibold text-rose-400">
                Split is disabled while a quarantined wallet is in the circle — remove it to continue.
              </p>
            )}

            <span className="inline-flex items-center gap-2">
              <button
                type="button"
                data-testid="share-circle-link-button"
                onClick={() => void handleShareCircleLink()}
                className="min-h-[44px] rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-label font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                {ui.shareCircleLinkBtn}
              </button>
              <span
                role="status"
                aria-live="polite"
                data-testid="share-circle-link-status"
                className="text-label font-semibold text-emerald-400"
              >
                {shareCircleStatus}
              </span>
            </span>
          </div>
        </form>

        {circleError ? (
          <div
            id="circle-error"
            role="alert"
            data-testid="circle-error"
            className="rounded-xl border border-action-edge bg-surface-2 p-3 text-body text-rose-500"
          >
            {circleError}
          </div>
        ) : null}

        {circleResult ? (
          <div
            className="flex flex-col gap-3"
            data-testid="circle-results"
            aria-busy={circleLoading ? "true" : undefined}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3">
              <div>
                <p className="text-micro uppercase tracking-wider text-slate-400">
                  {ui.circleScoreTitle}
                </p>
                <p className="text-display font-bold text-sky-500 money">
                  {circleResult.readinessScore100}/100
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <span
                  data-testid="circle-ceremony-badge"
                  className="rounded-full border border-sky-500/40 bg-sky-500/10 px-3 py-1 text-micro font-semibold text-sky-400"
                >
                  {formatCeremonyLabel(circleResult.ceremonyTier, ui)}
                </span>
                <span
                  data-testid="circle-verdict-badge"
                  className={`rounded-full border px-3 py-1 text-label font-semibold ${verdictBadgeClasses(circleResult.readinessVerdict)}`}
                >
                  {formatVerdictLabel(circleResult.readinessVerdict, ui)}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase text-slate-400">{ui.independentSeatsTitle}</p>
                <p className="mt-1 text-body font-bold text-foreground money">
                  {circleResult.effectiveIndependentSeats} / {circleResult.seatCount}
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase text-slate-400">{ui.weakestLinkTitle}</p>
                <p className="mt-1 text-body font-bold text-foreground money">
                  ${circleResult.weakestLinkCapUsdc.toLocaleString("en-US")} USDC
                </p>
              </div>
              <div className="rounded-xl border border-line bg-surface-2 p-3">
                <p className="text-micro uppercase text-slate-400">{ui.milestonePlanTitle}</p>
                <p className="mt-1 text-body font-bold text-foreground money">
                  {circleResult.suggestedMilestoneCount} x $
                  {circleResult.milestoneTranchesUsdc?.[0] ??
                    circleResult.suggestedMilestoneUsdc.toFixed(2)}{" "}
                  USDC
                </p>
              </div>
            </div>

            {circleResult.seats.every((s) => Boolean(s.seatShareExactUsdc)) ? (
              <div
                data-testid="circle-penny-determinism"
                className="rounded-xl border border-line bg-surface-2 px-3 py-2 text-label font-mono text-slate-300 money"
              >
                {ui.exactSharesPrefix}:{" "}
                {circleResult.seats.map((s) => `$${s.seatShareExactUsdc}`).join(" + ")} = $
                {circleResult.billTotalExactUsdc ?? circleResult.billTotalUsdc.toFixed(2)} (
                {ui.zeroDriftSuffix})
              </div>
            ) : null}

            <ul className="flex flex-col gap-1.5 rounded-xl border border-line bg-surface-2 p-3">
              {circleResult.recommendations.map((rec, i) => (
                <li key={i} className="text-label text-slate-400">
                  {rec}
                </li>
              ))}
            </ul>

            <div className="flex flex-col gap-2">
              {circleResult.seats.map((seat) => (
                <div
                  key={`${seat.slot}-${seat.address}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 p-3 text-label"
                >
                  <div>
                    <p className="font-semibold text-foreground">
                      {ui.seatWord} {seat.slot}:{" "}
                      {seat.worldHandle ??
                        (technicalMode ? (
                          <span className="break-all font-mono">{seat.address}</span>
                        ) : (
                          <span>
                            {ui.accountFallbackPrefix} ···{seat.address.slice(-4)}
                          </span>
                        ))}
                    </p>
                    <p className="text-slate-400">
                      {seat.vetoZero || seat.score100 === 0
                        ? "0/100 · Quarantined ($0 Cap)"
                        : `${seat.bandId} · Score ${seat.score100} · Cap $${seat.humanCapUsdc.toLocaleString("en-US")} USDC${
                            seat.seatShareExactUsdc ? ` · $${seat.seatShareExactUsdc}` : ""
                          }`}
                    </p>
                  </div>
                  <span
                    className={
                      seat.vetoZero || seat.score100 === 0
                        ? "font-semibold text-rose-400"
                        : seat.cautionCount > 0
                          ? "font-semibold text-amber-400"
                          : "font-semibold text-emerald-400"
                    }
                  >
                    {seat.vetoZero || seat.score100 === 0
                      ? "Quarantined"
                      : seat.cautionCount > 0
                        ? `${seat.cautionCount} ${ui.cautionWord}`
                        : ui.clearWord}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-end">
              <a
                href={publicCompareHref}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="circle-public-web-link"
                className="inline-flex min-h-[44px] items-center rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-label font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
              >
                {ui.openPublicCompareLabel}
              </a>
            </div>
          </div>
        ) : null}
      </section>

      {/* Tab 3: Receipt Verifier */}
      <section
        role="tabpanel"
        id="trust-panel-verifier"
        data-testid="trust-panel-verifier"
        aria-labelledby="trust-tab-verifier"
        hidden={activeTab !== "verifier"}
        className="flex flex-col gap-3 rounded-2xl border border-line bg-surface p-4"
      >
        <div>
          <label
            htmlFor="receipt-verifier-input"
            className="block text-label font-semibold text-foreground"
          >
            {ui.verifierInputLabel}
          </label>
          <textarea
            id="receipt-verifier-input"
            name="attestation"
            data-testid="verifier-json-input"
            rows={7}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            value={verifierJson}
            onChange={(e) => setVerifierJson(e.target.value)}
            placeholder='{"schema":"tandahbs-eip712-attestation/v3", ...}'
            className="mt-1 w-full rounded-xl border border-line bg-surface-2 px-3 py-2 text-label font-mono text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            data-testid="verifier-verify-button"
            onClick={handleVerifyReceipt}
            className="min-h-[48px] rounded-xl border border-card-edge bg-surface-2 px-3.5 py-2 text-body font-semibold text-sky-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {ui.verifyReceiptBtn}
          </button>
          <button
            type="button"
            data-testid="verifier-load-button"
            onClick={handleLoadCurrentReceipt}
            className="min-h-[44px] rounded-xl border border-line bg-surface-2 px-3.5 py-2 text-body font-semibold text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {ui.loadCurrentReceiptBtn}
          </button>
          <button
            type="button"
            data-testid="verifier-tamper-button"
            onClick={handleSimulateTamper}
            className="min-h-[44px] rounded-xl border border-action-edge bg-surface-2 px-3.5 py-2 text-body font-semibold text-rose-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {ui.simulateTamperBtn}
          </button>
        </div>

        {verifierHint ? (
          <p className="text-label text-slate-400" data-testid="verifier-hint">
            {verifierHint}
          </p>
        ) : null}

        {verification ? (
          <div
            data-testid="verifier-results"
            className={`flex flex-col gap-2 rounded-xl border p-3 ${
              verification.valid
                ? "border-emerald-500/40 bg-surface-2"
                : "border-action-edge bg-surface-2"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p
                data-testid="verifier-validity-label"
                className={`text-body font-bold ${
                  verification.valid ? "text-emerald-400" : "text-rose-500"
                }`}
              >
                {verification.valid
                  ? ui.validReceiptLabel
                  : verification.tampered
                    ? ui.tamperedReceiptLabel
                    : ui.invalidReceiptLabel}
              </p>
              <span className="text-micro text-slate-400">
                {verification.expired ? ui.expiredWord : `TTL ${verification.remainingTtlSec}s`}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 text-label text-slate-400">
              <p>
                {ui.subjectLabel}:{" "}
                <span className="font-mono text-foreground">{verification.subject ?? "unknown"}</span>
              </p>
              <p>
                {ui.bandScoreLabel}:{" "}
                <span className="font-semibold text-foreground">
                  {verification.bandId ?? "--"} · {verification.score100 ?? "--"}
                </span>
              </p>
              <p>
                {ui.digestMatchLabel}:{" "}
                <span className="font-semibold text-foreground">
                  {verification.digestMatch ? ui.matchWord : ui.mismatchWord}
                </span>
              </p>
              <p>
                {ui.chainsDecodedLabel}:{" "}
                <span className="font-semibold text-foreground">
                  {verification.activeChains.length > 0
                    ? verification.activeChains.map((c) => c.name).join(", ")
                    : ui.noneWord}
                </span>
              </p>
            </div>

            <p className="text-label text-slate-400">
              {ui.cautionsDecodedLabel}:{" "}
              {verification.decodedCautions.length > 0
                ? verification.decodedCautions.join(", ")
                : ui.noneWord}
            </p>
            {verification.reasons.length > 0 ? (
              <p className="text-label text-rose-500" data-testid="verifier-reasons">
                {ui.reasonsLabel}: {verification.reasons.join(", ")}
              </p>
            ) : null}
          </div>
        ) : null}
      </section>
    </div>
  );
}
