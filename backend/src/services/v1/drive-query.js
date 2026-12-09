/** Escapa um valor para dentro de aspas simples numa query do Drive (q=): \ e ' viram \\ e \'. */
export const driveQueryString = (value) => String(value).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
