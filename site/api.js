// Conversa com o servidor e o que fica guardado neste aparelho
export class Falha extends Error {
  constructor(status, corpo) {
    super(corpo.erro || 'Algo deu errado. Tente de novo.');
    this.status = status;
    this.corpo = corpo;
  }
}

async function pedir(rota, opcoes) {
  let r;
  try {
    r = await fetch(`api/${rota}`, { signal: AbortSignal.timeout(20000), ...opcoes });
  } catch {
    throw new Falha(0, { erro: 'Sem conexão. Confira a internet e tente de novo.' });
  }
  const c = await r.json().catch(() => ({}));
  // Sem resposta do nosso servidor, o Caddy devolve 502 sem JSON
  if (!r.ok) throw new Falha(r.status >= 502 ? 0 : r.status, c);
  return c;
}

export const buscar = (rota, versao) =>
  pedir(rota, { cache: 'no-store', headers: versao ? { 'X-Versao': String(versao) } : {} });
export const enviar = (rota, corpo = {}) =>
  pedir(rota, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(corpo) });

// O navegador pode negar o armazenamento (modo privado): o site segue sem ele
export function guardar(chave, valor) {
  try {
    if (valor === null) localStorage.removeItem(`mural-${chave}`);
    else localStorage.setItem(`mural-${chave}`, JSON.stringify(valor));
  } catch { /* fica so na memoria */ }
}
export function lembrar(chave, padrao = null) {
  try { return JSON.parse(localStorage.getItem(`mural-${chave}`)) ?? padrao; } catch { return padrao; }
}
export function esquecerCopias() {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('mural-copia-')) localStorage.removeItem(k);
    localStorage.removeItem('mural-ultima');
  } catch { /* nada guardado */ }
}
