// Leave room for the multipart envelope inside Vercel's 4.5 MB request cap.
export const IMPORT_UPLOAD_MAX_BYTES = 4_000_000;
export const IMPORT_UPLOAD_LIMIT_LABEL = "4 MB";
export const IMPORT_UPLOAD_TOO_LARGE = `Arquivo grande demais. Escolha um arquivo de até ${IMPORT_UPLOAD_LIMIT_LABEL}.`;
