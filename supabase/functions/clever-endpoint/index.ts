// Edge Function `register`
// Flujo: la página llama aquí justo después de iniciar sesión con Discord.
//  1) Valida la sesión del usuario (JWT).
//  2) Saca su ID de Discord de la identidad OAuth verificada por Supabase
//     (NUNCA de lo que mande la página ni de user_metadata, que el usuario puede editar).
//  3) Pregunta a Discord, con el token del bot, si está en el server y qué roles tiene.
//  4) Con rol autorizado → crea/actualiza su cuenta. Sin rol → rechaza, y si es un usuario
//     nuevo borra su registro para no dejar rastro.
//  5) (Fase 2) Con la cuenta guardada, crea su persona y perfiles (ensure_account_person).
import { createClient } from 'npm:@supabase/supabase-js@2'

const DISCORD_API = 'https://discord.com/api/v10'
const USER_AGENT = 'DiscordBot (https://the-fraka-list.github.io/fraka-list.v3/, 1.0)'
const ROLE_PRIORITY = ['mod', 'vip', 'rising'] as const

function config() {
  return {
    botToken: Deno.env.get('DISCORD_BOT_TOKEN') ?? '',
    guildId: Deno.env.get('DISCORD_GUILD_ID') ?? '',
    roleIds: {
      mod: Deno.env.get('ROLE_ID_MOD') ?? '',
      vip: Deno.env.get('ROLE_ID_VIP') ?? '',
      rising: Deno.env.get('ROLE_ID_RISING') ?? '',
    } as Record<string, string>,
    allowedOrigins: (Deno.env.get('ALLOWED_ORIGINS') ?? 'https://the-fraka-list.github.io')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean),
    supabaseUrl: Deno.env.get('SUPABASE_URL') ?? '',
    secretKey: getSecretKey(),
  }
}

// Claves nuevas (sb_secret_...) o, si el proyecto aún las tiene, la service_role clásica.
function getSecretKey(): string {
  try {
    const keys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')
    if (keys && typeof keys.default === 'string' && keys.default) return keys.default
  } catch (_) { /* seguimos con la clásica */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? ''
}

function getDiscordId(user: any): string | null {
  const identity = (user?.identities ?? []).find((i: any) => i?.provider === 'discord')
  const candidate = identity?.identity_data?.provider_id ?? identity?.identity_data?.sub ?? null
  return typeof candidate === 'string' && /^[0-9]{15,25}$/.test(candidate) ? candidate : null
}

function pickRole(memberRoles: string[], roleIds: Record<string, string>): string | null {
  const owned = new Set(memberRoles)
  for (const role of ROLE_PRIORITY) {
    if (roleIds[role] && owned.has(roleIds[role])) return role
  }
  return null
}

async function fetchMember(cfg: ReturnType<typeof config>, discordId: string) {
  const res = await fetch(`${DISCORD_API}/guilds/${cfg.guildId}/members/${discordId}`, {
    headers: { Authorization: `Bot ${cfg.botToken}`, 'User-Agent': USER_AGENT },
  })
  if (res.ok) return { kind: 'ok' as const, member: await res.json() }
  let code = 0
  try { code = (await res.json())?.code ?? 0 } catch (_) { /* sin cuerpo */ }
  // 10007 = Unknown Member (no está en el server). Otros 404 (p. ej. 10004 = server mal configurado)
  // NO deben tratarse como "no está": serían un error nuestro.
  if (res.status === 404 && code === 10007) return { kind: 'not_in_guild' as const }
  return { kind: 'error' as const, http: res.status, code }
}

Deno.serve(async (req: Request) => {
  const cfg = config()
  const origin = req.headers.get('origin')
  const cors = {
    'Access-Control-Allow-Origin': origin && cfg.allowedOrigins.includes(origin) ? origin : cfg.allowedOrigins[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  }
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })

  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405)

  if (!cfg.botToken || !cfg.guildId || !cfg.roleIds.mod || !cfg.roleIds.vip || !cfg.roleIds.rising ||
      !cfg.supabaseUrl || !cfg.secretKey) {
    console.error('Configuración incompleta: faltan secretos de la función')
    return json({ error: 'server_misconfigured' }, 500)
  }

  const jwt = (req.headers.get('authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!jwt) return json({ error: 'unauthorized' }, 401)

  const admin = createClient(cfg.supabaseUrl, cfg.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  const { data: userData, error: userErr } = await admin.auth.getUser(jwt)
  const user = userData?.user
  if (userErr || !user) return json({ error: 'unauthorized' }, 401)

  const { data: existing, error: existingErr } = await admin
    .from('accounts').select('*').eq('user_id', user.id).maybeSingle()
  if (existingErr) {
    console.error('No se pudo leer accounts:', existingErr.message)
    return json({ error: 'database_error' }, 500)
  }

  // Un usuario nuevo que no cumple no debe dejar rastro en Supabase Auth.
  const rejectNew = async () => {
    if (!existing) {
      const { error } = await admin.auth.admin.deleteUser(user.id)
      if (error) console.error('No se pudo borrar el usuario rechazado:', error.message)
    }
  }

  const discordId = getDiscordId(user)
  if (!discordId) {
    await rejectNew()
    return json({ error: 'not_discord' }, 403)
  }

  const result = await fetchMember(cfg, discordId)
  if (result.kind === 'error') {
    console.error('Discord respondió con error', result.http, result.code)
    return json({ error: 'discord_error' }, 502) // no tocamos nada: puede ser un fallo temporal o de configuración
  }

  if (result.kind === 'not_in_guild') {
    await rejectNew()
    return json({ error: 'not_in_guild' }, 403)
  }

  const member = result.member
  const role = pickRole(Array.isArray(member?.roles) ? member.roles : [], cfg.roleIds)

  if (!role) {
    await rejectNew()
    if (existing && existing.status === 'active') {
      await admin.from('accounts')
        .update({ status: 'hidden', updated_at: new Date().toISOString() }).eq('user_id', user.id)
    }
    return json({ error: 'no_role' }, 403)
  }

  if (existing?.status === 'banned') return json({ error: 'banned' }, 403)

  const { data: saved, error: saveErr } = await admin.from('accounts').upsert({
    user_id: user.id,
    discord_id: discordId,
    role,
    status: 'active', // recuperó el rol si estaba 'hidden'; 'banned' ya se cortó arriba
    username: member?.user?.username ?? 'desconocido',
    global_name: member?.user?.global_name ?? null,
    nick: member?.nick ?? null,
    avatar_hash: member?.user?.avatar ?? null,
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' }).select('discord_id, role, status, username, global_name, nick, avatar_hash, created_at').single()

  if (saveErr) {
    console.error('No se pudo guardar la cuenta:', saveErr.message)
    return json({ error: saveErr.code === '23505' ? 'discord_already_linked' : 'database_error' }, saveErr.code === '23505' ? 409 : 500)
  }

  // Fase 2: asegura la persona de esta cuenta (nombre de records) y sus perfiles según el rol.
  // No bloquea el login: si falla se reintenta solo en la siguiente carga de página.
  const { error: ensureErr } = await admin.rpc('ensure_account_person', { p_actor: user.id })
  if (ensureErr) console.error('ensure_account_person falló:', ensureErr.message)

  return json({ account: saved })
})
