/**
 * Single destination for feature/bug reports: the subject is what the support
 * mailbox filters on, so every "propose a feature" entry point must use it.
 */
const CONTACT_EMAIL = "louis.soltysiak@student.junia.com";
const CONTACT_SUBJECT = "Support/feature pour Mauria";

export const CONTACT_URL = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    CONTACT_SUBJECT
)}`;

/**
 * Demande d'ajout d'une association : pas de création self-service, l'asso
 * n'existe qu'après ajout dans Supabase — le mail liste les prérequis.
 */
const ASSO_SUBJECT = "Ajout d'une association sur Mauria";
const ASSO_BODY = [
    "Nom de l'association :",
    "Description :",
    "Lien de contact (Instagram, site…) :",
    "Image (logo) en pièce jointe :",
].join("\n");

export const ASSO_CONTACT_URL = `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(
    ASSO_SUBJECT
)}&body=${encodeURIComponent(ASSO_BODY)}`;

/**
 * Contact for privacy / data-protection requests (RGPD art. 15-22).
 * Same mailbox as the in-app support for now (decision 2026-12-07); a
 * dedicated privacy@ address is still recommended before scaling.
 */
export const PRIVACY_CONTACT_EMAIL = "louis.soltysiak@student.junia.com";
