import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { demo } from "./demo";
import { SUGESTOES_BUSCAS, SUGESTOES_FONTES } from "./sugestoes";
import type { Busca, Gerencia, Execucao, Fonte, Historico, Membro, Noticia, Oportunidade, Perfil, Secao } from "./tipos";

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const chave = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const MODO_DEMO = !url || !chave;
export const sb: SupabaseClient | null = MODO_DEMO ? null : createClient(url!, chave!, { auth: { flowType: "pkce" } });

function ok<T>(r: { data: T | null; error: { message: string } | null }): T {
  if (r.error) throw new Error(traduzirErro(r.error.message));
  return r.data as T;
}

export function traduzirErro(msg: string): string {
  if (/Invalid login credentials/i.test(msg)) return "E-mail ou senha incorretos.";
  if (/Email not confirmed/i.test(msg)) return "Confirme o e-mail antes de entrar, ou peça a um admin para confirmar sua conta no Supabase.";
  if (/duplicate key/i.test(msg)) return "Já existe um item com esse endereço.";
  if (/row-level security/i.test(msg)) return "Seu e-mail ainda não está na equipe. Peça a um admin para incluí-lo.";
  if (/Failed to fetch/i.test(msg)) return "Sem conexão com o banco. Verifique a internet ou se o projeto do Supabase está pausado.";
  return msg;
}

// Gerência que o painel está mostrando. Fontes, buscas e régua são lidas e gravadas só dela.
let gerenciaAtual: Gerencia = "mobilidade";
export function definirGerencia(g: Gerencia) {
  gerenciaAtual = g;
}
export const gerenciaDaVez = () => gerenciaAtual;
const daAtual = (x: { gerencia?: Gerencia | null }) => (x.gerencia ?? "mobilidade") === gerenciaAtual;
/** Sem a coluna gerencia no banco (gerencias.sql não rodou), tudo é de mobilidade e nada é filtrado ou gravado. */
let bancoTemGerencia = true;

export const api = {
  async oportunidades(): Promise<Oportunidade[]> {
    if (!sb) return demo.oportunidades;
    const todas: Oportunidade[] = [];
    for (let de = 0; ; de += 1000) {
      const lote = ok(
        await sb.from("oportunidades").select("*").order("descoberto_em", { ascending: false }).range(de, de + 999),
      ) as Oportunidade[];
      todas.push(...lote);
      if (lote.length < 1000) break;
    }
    return todas;
  },
  async atualizarOportunidade(id: number, valores: Partial<Oportunidade>): Promise<Oportunidade> {
    if (!sb) return demo.atualizar(id, valores);
    return ok(await sb.from("oportunidades").update(valores).eq("id", id).select().single()) as Oportunidade;
  },
  async historico(id: number): Promise<Historico[]> {
    if (!sb) return demo.historico.filter((h) => h.oportunidade_id === id);
    return ok(await sb.from("historico").select("*").eq("oportunidade_id", id).order("em", { ascending: false })) as Historico[];
  },

  async fontes(): Promise<Fonte[]> {
    if (!sb) return demo.fontes.filter(daAtual);
    const r = await sb.from("fontes").select("*").order("nome");
    if (r.error) throw new Error(traduzirErro(r.error.message));
    const todas = r.data as Fonte[];
    bancoTemGerencia = todas.length === 0 || todas.some((f) => "gerencia" in f);
    return todas.filter(daAtual);
  },
  async salvarFonte(f: Partial<Fonte> & { id?: number }): Promise<void> {
    if (!sb) return demo.salvarFonte(f.id ? f : { ...f, gerencia: gerenciaAtual });
    const { id, ...resto } = f;
    if (id) ok(await sb.from("fontes").update(resto).eq("id", id));
    else ok(await sb.from("fontes").insert(bancoTemGerencia ? { ...resto, gerencia: gerenciaAtual } : resto));
  },
  /** Traz as sugestões de sites e buscas da seção para a gerência atual. O que já existe não se repete. */
  async adicionarSugestoes(secao: Secao, autor: string): Promise<number> {
    const fontes = (await api.fontes()).filter((f) => (f.secao ?? "oportunidades") === secao);
    const buscas = (await api.buscas()).filter((b) => (b.secao ?? "oportunidades") === secao);
    const novasFontes = SUGESTOES_FONTES.filter((s) => s.gerencia === gerenciaAtual && s.secao === secao && !fontes.some((f) => f.url === s.url));
    const novasBuscas = SUGESTOES_BUSCAS.filter((s) => s.gerencia === gerenciaAtual && s.secao === secao && !buscas.some((b) => b.consulta === s.consulta && b.motor === s.motor));
    for (const s of novasFontes) {
      await api.salvarFonte({ nome: s.nome, url: s.url, tipo: s.tipo, financiador: s.financiador ?? null, observacao: s.observacao, criado_por: autor, ...(secao === "atualidade" ? { secao } : {}) });
    }
    for (const s of novasBuscas) {
      await api.salvarBusca({ consulta: s.consulta, motor: s.motor, idioma: s.idioma, criado_por: autor, ...(secao === "atualidade" ? { secao } : {}) });
    }
    return novasFontes.length + novasBuscas.length;
  },
  async removerFonte(id: number): Promise<void> {
    if (!sb) return demo.removerFonte(id);
    ok(await sb.from("fontes").delete().eq("id", id));
  },

  async buscas(): Promise<Busca[]> {
    if (!sb) return demo.buscas.filter(daAtual);
    return (ok(await sb.from("buscas").select("*").order("id")) as Busca[]).filter(daAtual);
  },
  async salvarBusca(b: Partial<Busca> & { id?: number }): Promise<void> {
    if (!sb) return demo.salvarBusca(b.id ? b : { ...b, gerencia: gerenciaAtual });
    const { id, ...resto } = b;
    if (id) ok(await sb.from("buscas").update(resto).eq("id", id));
    else ok(await sb.from("buscas").insert(bancoTemGerencia ? { ...resto, gerencia: gerenciaAtual } : resto));
  },
  async removerBusca(id: number): Promise<void> {
    if (!sb) return demo.removerBusca(id);
    ok(await sb.from("buscas").delete().eq("id", id));
  },

  async perfil(): Promise<Perfil | null> {
    if (!sb) return gerenciaAtual === "meio_ambiente" ? demo.perfilMA : demo.perfil;
    const linhas = ok(await sb.from("perfil").select("*")) as Perfil[];
    return linhas.find(daAtual) ?? null;
  },
  async salvarPerfil(p: Partial<Perfil>, autor: string): Promise<void> {
    if (!sb) return demo.salvarPerfil(p, gerenciaAtual);
    const atual = await api.perfil();
    if (!atual) throw new Error("Esta gerência ainda não tem perfil. Rode supabase/gerencias.sql no Supabase.");
    ok(await sb.from("perfil").update({ ...p, atualizado_em: new Date().toISOString(), atualizado_por: autor }).eq("id", atual.id));
  },

  async membros(): Promise<Membro[]> {
    if (!sb) return demo.membros;
    return ok(await sb.from("membros").select("*").order("email")) as Membro[];
  },
  async definirRecebeEmail(eu: string, recebe: boolean): Promise<void> {
    if (!sb) return demo.atualizarMembro(eu, { recebe_email: recebe });
    ok(await sb.rpc("definir_recebe_email", { recebe }));
  },
  async definirMinhasGerencias(eu: string, gerencias: Gerencia[]): Promise<void> {
    if (!sb) return demo.atualizarMembro(eu, { gerencias });
    ok(await sb.rpc("definir_minhas_gerencias", { gerencias_novas: gerencias }));
  },
  /** Chave pública do envio de notificações (o robô cria o par na primeira rodada depois de supabase/push.sql). */
  async chavePublicaPush(): Promise<string | null> {
    if (!sb) return null;
    const r = await sb.rpc("chave_publica_push");
    return r.error ? null : ((r.data as string | null) ?? null);
  },
  async registrarPush(endpoint: string, p256dh: string, auth: string, aparelho: string): Promise<void> {
    if (!sb) return;
    ok(await sb.rpc("registrar_push", { p_endpoint: endpoint, p_p256dh: p256dh, p_auth: auth, p_aparelho: aparelho }));
  },
  async removerPush(endpoint: string): Promise<void> {
    if (!sb) return;
    ok(await sb.rpc("remover_push", { p_endpoint: endpoint }));
  },
  async definirMinhasCidades(eu: string, cidades: string[]): Promise<void> {
    if (!sb) return demo.atualizarMembro(eu, { cidades });
    ok(await sb.rpc("definir_minhas_cidades", { cidades_novas: cidades }));
  },
  async incluirMembro(email: string, papel: Membro["papel"]): Promise<void> {
    const limpo = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(limpo)) throw new Error("Esse e-mail não parece válido.");
    if (!sb) return demo.incluirMembro({ email: limpo, nome: null, papel, ativo: true, recebe_email: true, gerencias: ["mobilidade"], cidades: [] });
    ok(await sb.from("membros").upsert({ email: limpo, papel, ativo: true }, { onConflict: "email" }));
  },
  async atualizarMembro(email: string, valores: Partial<Membro>): Promise<void> {
    if (!sb) return demo.atualizarMembro(email, valores);
    ok(await sb.from("membros").update(valores).eq("email", email));
  },


  /** Notícias dos últimos `dias`. Devolve null se a tabela ainda não existe (atualidade.sql não rodou). */
  async noticias(dias = 90): Promise<Noticia[] | null> {
    if (!sb) return demo.noticias;
    const desde = new Date(Date.now() - dias * 86400000).toISOString();
    const todas: Noticia[] = [];
    for (let de = 0; de < 6000; de += 1000) {
      const r = await sb
        .from("noticias")
        .select("*")
        .gte("descoberto_em", desde)
        .order("descoberto_em", { ascending: false })
        .range(de, de + 999);
      if (r.error && /noticias|does not exist|schema cache/i.test(r.error.message)) return null;
      const lote = ok(r) as Noticia[];
      todas.push(...lote);
      if (lote.length < 1000) break;
    }
    return todas;
  },
  async destacarNoticia(id: number, destaque: boolean): Promise<Noticia> {
    if (!sb) return demo.destacar(id, destaque);
    return ok(await sb.from("noticias").update({ destaque }).eq("id", id).select().single()) as Noticia;
  },

  async execucoes(): Promise<Execucao[]> {
    if (!sb) return demo.execucoes;
    return ok(await sb.from("execucoes").select("*").order("iniciado_em", { ascending: false }).limit(30)) as Execucao[];
  },
};
