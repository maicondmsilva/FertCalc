/**
 * FertCalc Pro - Supabase Database Service
 * Central data access layer for all Supabase operations
 */

import { APP_SETTINGS_UPDATED_EVENT } from '../utils/appSettingsEvents';
import { defaultNotificationUrl } from '../utils/notificationLinks';
import { emptyOnError } from './queryErrors';
import { assertDeleted, toDeleteError } from '../utils/deleteErrors';
import { supabase } from './supabase';
import {
  User,
  AppSettings,
  Branch,
  Client,
  Agent,
  Brand,
  MacroMaterial,
  MicroMaterial,
  FinishedProduct,
  IncompatibilityRule,
  PriceList,
  PricingRecord,
  PricingHistoryEntry,
  Goal,
  Notification,
  FertigranPFormula,
  ComparisonHistory,
  CompatibilityCategory,
  UnifiedProduct,
  NutrientType,
  Unidade,
  Categoria,
  Indicador,
  Lancamento,
  MetaMensal,
  ConfiguracaoIndicador,
  DiasUteisMes,
  ProfitabilityAnalysis,
} from '../types';
import type { PriceListPdfSource } from '../utils/priceListPdfSelection';

// ============================================================
// APP SETTINGS
// ============================================================
export async function getAppSettings(): Promise<AppSettings | null> {
  const { data, error } = await supabase.from('app_settings').select('*').limit(1).single();
  if (error || !data) return null;
  return {
    companyName: data.company_name || '',
    companyLogo: data.company_logo || '',
    showCompanyName: data.show_company_name ?? true,
    companyCnpj: data.company_cnpj,
    pricingTerms: data.pricing_terms,
    defaultFactorBRL: data.default_factor_brl == null ? 0.8 : Number(data.default_factor_brl),
    defaultFactorUSD: data.default_factor_usd == null ? 0 : Number(data.default_factor_usd),
  };
}

export async function saveAppSettings(settings: AppSettings): Promise<void> {
  const { data: existing } = await supabase.from('app_settings').select('id').limit(1).single();
  const payload = {
    company_name: settings.companyName?.trim() || '',
    company_logo: settings.companyLogo,
    show_company_name: settings.showCompanyName ?? true,
    company_cnpj: settings.companyCnpj,
    pricing_terms: settings.pricingTerms,
    default_factor_brl: settings.defaultFactorBRL ?? 0.8,
    default_factor_usd: settings.defaultFactorUSD ?? 0,
    updated_at: new Date().toISOString(),
  };
  // .select() devolve as linhas gravadas: se o banco recusar em silêncio (sem
  // permissão), nenhuma linha volta e avisamos em vez de dizer "salvo".
  const write = (values: Record<string, unknown>) =>
    existing?.id
      ? supabase.from('app_settings').update(values).eq('id', existing.id).select('id')
      : supabase.from('app_settings').insert(values).select('id');
  let { data, error } = await write(payload);
  // Enquanto a migração da opção "mostrar nome" não estiver aplicada, salva o resto.
  if (error?.code === 'PGRST204' && /show_company_name/.test(error.message || '')) {
    const { show_company_name: _ignored, ...withoutShowName } = payload;
    ({ data, error } = await write(withoutShowName));
  }
  if (error?.code === '42501' || (!error && (!data || data.length === 0))) {
    throw new Error('Somente administradores podem alterar a personalização da empresa.');
  }
  if (error) throw error;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(APP_SETTINGS_UPDATED_EVENT));
  }
}

// ============================================================
// USERS
// ============================================================
export async function getUsers(): Promise<User[]> {
  // Logins do portal das transportadoras ficam fora das listas de pessoas do sistema.
  const { data, error } = await supabase
    .from('app_users')
    .select('*')
    .neq('role', 'transportadora')
    .order('name');
  if (error || !data) return emptyOnError(error, 'getUsers');
  return data.map(mapUser);
}

export async function getManagersOfUser(userId: string): Promise<User[]> {
  const { data, error } = await supabase
    .from('app_users')
    .select('*')
    .contains('managed_user_ids', [userId]);
  if (error || !data) return emptyOnError(error, 'getManagersOfUser');
  return data.map(mapUser);
}

export async function getUserByEmail(emailOrNickname: string): Promise<User | null> {
  const { data, error } = await supabase
    .from('app_users')
    .select('*')
    .or(`email.eq."${emailOrNickname}",nickname.eq."${emailOrNickname}"`)
    .maybeSingle();

  if (error || !data) return null;
  return mapUser(data);
}

export async function createUser(user: Omit<User, 'id'> & { id?: string }): Promise<User> {
  const { data, error } = await supabase
    .from('app_users')
    .insert({
      ...(user.id ? { id: user.id } : {}),
      email: user.email,
      name: user.name,
      nickname: user.nickname,
      role: user.role,
      ativo: user.ativo ?? true,
      managed_user_ids: user.managedUserIds || [],
      permissions: user.permissions || {},
      filiais_permitidas: user.filiais_permitidas || [],
      requer_alteracao_senha: user.requer_alteracao_senha ?? false,
      access_profile_id: user.accessProfileId || null,
      password: '', // satisfy legacy password column not-null constraint
    })
    .select()
    .single();
  if (error) throw error;
  return mapUser(data);
}

export async function updateUser(id: string, user: Partial<User>): Promise<void> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (user.email !== undefined) payload.email = user.email;
  if (user.name !== undefined) payload.name = user.name;
  if (user.nickname !== undefined) payload.nickname = user.nickname;
  if (user.role !== undefined) payload.role = user.role;
  if (user.ativo !== undefined) payload.ativo = user.ativo;
  if (user.managedUserIds !== undefined) payload.managed_user_ids = user.managedUserIds;
  if (user.permissions !== undefined) payload.permissions = user.permissions;
  if (user.filiais_permitidas !== undefined) payload.filiais_permitidas = user.filiais_permitidas;
  if (user.requer_alteracao_senha !== undefined)
    payload.requer_alteracao_senha = user.requer_alteracao_senha;
  if (user.accessProfileId !== undefined) payload.access_profile_id = user.accessProfileId || null;
  const { error } = await supabase.from('app_users').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteUser(id: string): Promise<void> {
  const { error } = await supabase.from('app_users').delete().eq('id', id);
  if (error) throw error;
}

export function mapUser(data: Record<string, unknown>): User {
  return {
    id: data.id,
    organizationId: data.organization_id,
    idNumeric: data.id_numeric,
    email: data.email,
    name: data.name,
    nickname: data.nickname || data.custom_code || '',
    // password omitido intencionalmente — não expor senhas no frontend
    ativo: !!data.ativo,
    role: data.role,
    managedUserIds: data.managed_user_ids || [],
    filiais_permitidas: (data.filiais_permitidas as string[]) || [],
    permissions: data.permissions || {},
    requer_alteracao_senha: !!data.requer_alteracao_senha,
    accessProfileId: (data.access_profile_id as string | null) || undefined,
  } as User;
}

// ============================================================
// BRANCHES
// ============================================================
export async function getBranches(): Promise<Branch[]> {
  const { data, error } = await supabase.from('branches').select('*').order('id_numeric');
  if (error || !data) return emptyOnError(error, 'getBranches');
  return data.map((d) => ({
    id: d.id,
    organizationId: d.organization_id,
    id_numeric: d.id_numeric,
    name: d.name,
    ativo: d.ativo ?? true,
  }));
}

export async function createBranch(branch: Omit<Branch, 'id'>): Promise<Branch> {
  const { data, error } = await supabase
    .from('branches')
    .insert({ name: branch.name, ativo: branch.ativo ?? true })
    .select()
    .single();
  if (error) throw error;
  return {
    id: data.id,
    organizationId: data.organization_id,
    id_numeric: data.id_numeric,
    name: data.name,
    ativo: data.ativo,
  };
}

export async function updateBranch(id: string, branch: Partial<Branch>): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (branch.name !== undefined) payload.name = branch.name;
  if (branch.ativo !== undefined) payload.ativo = branch.ativo;
  const { error } = await supabase.from('branches').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteBranch(id: string): Promise<void> {
  const { data, error } = await supabase.from('branches').delete().eq('id', id).select('id');
  if (error) throw toDeleteError(error);
  assertDeleted(data);
}

// ============================================================
// CLIENTS
// ============================================================
export async function getClients(): Promise<Client[]> {
  const { data, error } = await supabase.from('clients').select('*').order('name');
  if (error || !data) return emptyOnError(error, 'getClients');
  return data.map(mapClient);
}

export async function getNextClientCode(): Promise<string> {
  const { data } = await supabase.from('clients').select('code');
  if (!data || data.length === 0) return '1';
  const nums = data.map((d) => parseInt(d.code || '0', 10)).filter((n) => !isNaN(n));
  const max = nums.length > 0 ? Math.max(...nums) : 0;
  return String(max + 1);
}

export async function createClient(client: Omit<Client, 'id'>): Promise<Client> {
  const { data, error } = await supabase
    .from('clients')
    .insert(clientToDb(client))
    .select()
    .single();
  if (error) throw error;
  return mapClient(data);
}

export async function createClientsBulk(clients: Omit<Client, 'id'>[]): Promise<void> {
  const dbClients = clients.map(clientToDb);
  // Supabase limits bulk inserts to 1000 rows
  const BATCH_SIZE = 1000;
  for (let i = 0; i < dbClients.length; i += BATCH_SIZE) {
    const batch = dbClients.slice(i, i + BATCH_SIZE);
    const { error } = await supabase.from('clients').insert(batch);
    if (error) throw error;
  }
}

export async function updateClient(id: string, client: Partial<Client>): Promise<void> {
  const { error } = await supabase
    .from('clients')
    .update({ ...clientToDb(client as any), updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteClient(id: string): Promise<void> {
  const { error } = await supabase.from('clients').delete().eq('id', id);
  if (error) throw error;
}

export function clientToDb(client: Partial<Client>) {
  const d: Record<string, unknown> = {};
  if (client.code !== undefined) d.code = client.code;
  if (client.name !== undefined) d.name = client.name;
  if (client.document !== undefined) d.document = client.document;
  if (client.email !== undefined) d.email = client.email;
  if (client.phone !== undefined) d.phone = client.phone;
  if (client.stateRegistration !== undefined) d.state_registration = client.stateRegistration;
  if (client.fazenda !== undefined) d.fazenda = client.fazenda;
  if (client.address !== undefined) d.address = client.address;
  if (client.deliveryAddress !== undefined) d.delivery_address = client.deliveryAddress;
  if (client.deliverySameAsAddress !== undefined)
    d.delivery_same_as_address = client.deliverySameAsAddress;
  return d;
}

export function mapClient(data: Record<string, unknown>): Client {
  return {
    id: data.id,
    organizationId: data.organization_id,
    code: data.code,
    name: data.name,
    document: data.document,
    email: data.email,
    phone: data.phone,
    stateRegistration: data.state_registration,
    fazenda: data.fazenda,
    address: data.address,
    deliveryAddress: data.delivery_address,
    deliverySameAsAddress: data.delivery_same_as_address,
  } as Client;
}

// ============================================================
// AGENTS
// ============================================================
export async function getAgents(): Promise<Agent[]> {
  const { data, error } = await supabase.from('agents').select('*').order('name');
  if (error || !data) return emptyOnError(error, 'getAgents');
  return data.map(mapAgent);
}

export async function getNextAgentCode(): Promise<string> {
  const { data } = await supabase.from('agents').select('code');
  if (!data || data.length === 0) return '1';
  const nums = data.map((d) => parseInt(d.code || '0', 10)).filter((n) => !isNaN(n));
  const max = nums.length > 0 ? Math.max(...nums) : 0;
  return String(max + 1);
}

export async function createAgent(agent: Omit<Agent, 'id'>): Promise<Agent> {
  const { data, error } = await supabase.from('agents').insert(agentToDb(agent)).select().single();
  if (error) throw error;
  return mapAgent(data);
}

export async function createAgentsBulk(agents: Omit<Agent, 'id'>[]): Promise<void> {
  const dbAgents = agents.map(agentToDb);
  const BATCH_SIZE = 1000;
  for (let i = 0; i < dbAgents.length; i += BATCH_SIZE) {
    const batch = dbAgents.slice(i, i + BATCH_SIZE);
    const { error } = await supabase.from('agents').insert(batch);
    if (error) throw error;
  }
}

export async function updateAgent(id: string, agent: Partial<Agent>): Promise<void> {
  const { error } = await supabase
    .from('agents')
    .update({ ...agentToDb(agent as any), updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteAgent(id: string): Promise<void> {
  const { error } = await supabase.from('agents').delete().eq('id', id);
  if (error) throw error;
}

export function agentToDb(agent: Partial<Agent>) {
  const d: Record<string, unknown> = {};
  if (agent.code !== undefined) d.code = agent.code;
  if (agent.name !== undefined) d.name = agent.name;
  if (agent.document !== undefined) d.document = agent.document;
  if (agent.email !== undefined) d.email = agent.email;
  if (agent.phone !== undefined) d.phone = agent.phone;
  if (agent.ie !== undefined) d.ie = agent.ie;
  if (agent.address !== undefined) d.address = agent.address;
  return d;
}

export function mapAgent(data: Record<string, unknown>): Agent {
  return {
    id: data.id,
    organizationId: data.organization_id,
    code: data.code,
    name: data.name,
    document: data.document,
    email: data.email,
    phone: data.phone,
    ie: data.ie,
    address: data.address,
  } as Agent;
}

// ============================================================
// BRANDS
// ============================================================
export async function getBrands(): Promise<Brand[]> {
  const { data, error } = await supabase.from('brands').select('*').order('name');
  if (error || !data) return emptyOnError(error, 'getBrands');
  return data.map((d) => ({
    id: d.id,
    organizationId: d.organization_id,
    code: d.code,
    name: d.name,
  }));
}

export async function createBrand(brand: Omit<Brand, 'id'>): Promise<Brand> {
  const { data, error } = await supabase
    .from('brands')
    .insert({ code: brand.code, name: brand.name })
    .select()
    .single();
  if (error) throw error;
  return {
    id: data.id,
    organizationId: data.organization_id,
    code: data.code,
    name: data.name,
  };
}

export async function updateBrand(id: string, brand: Partial<Brand>): Promise<void> {
  const { error } = await supabase
    .from('brands')
    .update({ code: brand.code, name: brand.name })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteBrand(id: string): Promise<void> {
  const { count } = await supabase
    .from('macro_materials')
    .select('id', { count: 'exact', head: true })
    .eq('brand_id', id);
  if (count && count > 0) {
    throw new Error(
      `A marca está em ${count} produto${count > 1 ? 's' : ''}. Troque a marca desses produtos antes de excluir.`
    );
  }
  const { error } = await supabase.from('brands').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// MACRO MATERIALS
// ============================================================
export async function getMacroMaterials(): Promise<MacroMaterial[]> {
  const [{ data, error }, assignments] = await Promise.all([
    supabase.from('macro_materials').select('*').order('name'),
    getExtraProductLocationAssignments(),
  ]);
  if (error || !data) return emptyOnError(error, 'getMacroMaterials');
  return data.map((item) => ({
    ...mapMacro(item),
    ...(assignments && {
      extraLoadingLocationIds: assignments.macro.get(item.id) || [],
    }),
  }));
}

export async function createMacroMaterial(
  material: Omit<MacroMaterial, 'id'>
): Promise<MacroMaterial> {
  const { data, error } = await supabase
    .from('macro_materials')
    .insert(macroToDb(material))
    .select()
    .single();
  if (error) throw error;
  return mapMacro(data);
}

export async function updateMacroMaterial(
  id: string,
  material: Partial<MacroMaterial>
): Promise<void> {
  const { error } = await supabase
    .from('macro_materials')
    .update({ ...macroToDb(material as any), updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;

  // Auto-sync into Price Lists
  await syncProductToPriceLists(id, material, 'macro');
}

export async function deleteMacroMaterial(id: string): Promise<void> {
  const { error } = await supabase.from('macro_materials').delete().eq('id', id);
  if (error) throw error;
}

function macroToDb(m: Partial<MacroMaterial>) {
  const d: Record<string, unknown> = {};
  if (m.code !== undefined) d.code = m.code;
  if (m.name !== undefined) d.name = m.name;
  if (m.n !== undefined) d.n = m.n;
  if (m.p !== undefined) d.p = m.p;
  if (m.k !== undefined) d.k = m.k;
  if (m.s !== undefined) d.s = m.s;
  if (m.ca !== undefined) d.ca = m.ca;
  if (m.microGuarantees !== undefined) d.micro_guarantees = m.microGuarantees;
  // Send null when brandId is empty string to avoid UUID type error
  if (m.brandId !== undefined) d.brand_id = m.brandId === '' ? null : m.brandId;
  if (m.categories !== undefined) d.categories = m.categories;
  if (m.formulaSuffix !== undefined) d.formula_suffix = m.formulaSuffix;
  if (m.isPremiumLine !== undefined) d.is_premium_line = m.isPremiumLine;
  if (m.minQuantity !== undefined) d.min_quantity = m.minQuantity;
  if (m.maxQuantity !== undefined) d.max_quantity = m.maxQuantity;
  if (m.ativo !== undefined) d.ativo = m.ativo;
  if (m.availableInCalculatorWithoutPriceList !== undefined)
    d.available_in_calculator_without_price_list = m.availableInCalculatorWithoutPriceList;
  return d;
}

function mapMacro(data: Record<string, unknown>): MacroMaterial {
  return {
    id: data.id,
    organizationId: data.organization_id,
    code: data.code,
    name: data.name,
    n: Number(data.n),
    p: Number(data.p),
    k: Number(data.k),
    s: Number(data.s),
    ca: Number(data.ca),
    microGuarantees: data.micro_guarantees || [],
    brandId: data.brand_id,
    categories: data.categories || [],
    formulaSuffix: data.formula_suffix,
    isPremiumLine: data.is_premium_line || false,
    minQuantity: data.min_quantity ? Number(data.min_quantity) : 0,
    maxQuantity: data.max_quantity ? Number(data.max_quantity) : 0,
    ativo: data.ativo !== false,
    availableInCalculatorWithoutPriceList: data.available_in_calculator_without_price_list || false,
  } as MacroMaterial;
}

// ============================================================
// MICRO MATERIALS
// ============================================================
export async function getMicroMaterials(): Promise<MicroMaterial[]> {
  const [{ data, error }, assignments] = await Promise.all([
    supabase.from('micro_materials').select('*').order('name'),
    getExtraProductLocationAssignments(),
  ]);
  if (error || !data) return emptyOnError(error, 'getMicroMaterials');
  return data.map((item) => ({
    ...mapMicro(item),
    ...(assignments && {
      extraLoadingLocationIds: assignments.micro.get(item.id) || [],
    }),
  }));
}

interface ExtraProductLocationAssignments {
  macro: Map<string, string[]>;
  micro: Map<string, string[]>;
}

async function getExtraProductLocationAssignments(): Promise<ExtraProductLocationAssignments | null> {
  const { data, error } = await supabase
    .from('calculator_extra_product_locations')
    .select('macro_material_id, micro_material_id, local_carregamento_id');

  if (error) {
    // Mantém compatibilidade durante a janela entre a publicação do app e da migration.
    if (error.code !== '42P01' && error.code !== 'PGRST205') {
      console.error('[getExtraProductLocationAssignments] Failed to load assignments:', error);
    }
    return null;
  }

  const assignments: ExtraProductLocationAssignments = {
    macro: new Map(),
    micro: new Map(),
  };
  (data || []).forEach((row) => {
    const productType = row.macro_material_id ? 'macro' : 'micro';
    const productId = row.macro_material_id || row.micro_material_id;
    if (!productId) return;
    const current = assignments[productType].get(productId) || [];
    assignments[productType].set(productId, [...current, row.local_carregamento_id]);
  });
  return assignments;
}

async function saveCatalogMaterialAtomically(
  productType: 'macro' | 'micro',
  productId: string | undefined,
  payload: Record<string, unknown>,
  enabled: boolean,
  locationIds: string[]
): Promise<string> {
  const { data, error } = await supabase.rpc('save_catalog_material', {
    p_product_type: productType,
    p_product_id: productId || null,
    p_payload: payload,
    p_enabled: enabled,
    p_location_ids: [...new Set(locationIds.filter(Boolean))],
  });
  if (error) throw error;
  if (!data) throw new Error('O banco não retornou o produto salvo.');
  return String(data);
}

export async function createMicroMaterial(
  material: Omit<MicroMaterial, 'id'>
): Promise<MicroMaterial> {
  const { data, error } = await supabase
    .from('micro_materials')
    .insert(microToDb(material))
    .select()
    .single();
  if (error) throw error;
  return mapMicro(data);
}

export async function updateMicroMaterial(
  id: string,
  material: Partial<MicroMaterial>
): Promise<void> {
  const { error } = await supabase
    .from('micro_materials')
    .update({ ...microToDb(material as any), updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;

  // Auto-sync into Price Lists
  await syncProductToPriceLists(id, material, 'micro');
}

// ============================================================
// AUTO SYNC RAW MATERIALS -> PRICE LISTS
// ============================================================
async function syncProductToPriceLists(
  id: string,
  updates: Partial<MacroMaterial> | Partial<MicroMaterial>,
  type: 'macro' | 'micro'
) {
  try {
    const { data: priceLists } = await supabase.from('price_lists').select('id, macros, micros');
    if (!priceLists?.length) return;

    for (const pl of priceLists) {
      let changed = false;
      const targetArray = type === 'macro' ? pl.macros || [] : pl.micros || [];
      const updatedArray = targetArray.map((mat: Record<string, unknown>) => {
        if (mat.id === id) {
          changed = true;
          return { ...mat, ...updates };
        }
        return mat;
      });

      if (changed) {
        await supabase
          .from('price_lists')
          .update(type === 'macro' ? { macros: updatedArray } : { micros: updatedArray })
          .eq('id', pl.id);
      }
    }
  } catch (err) {
    console.error('Failed to sync product to price lists', err);
  }
}

export async function deleteMicroMaterial(id: string): Promise<void> {
  const { error } = await supabase.from('micro_materials').delete().eq('id', id);
  if (error) throw error;
}

function microToDb(m: Partial<MicroMaterial>) {
  const d: Record<string, unknown> = {};
  if (m.code !== undefined) d.code = m.code;
  if (m.name !== undefined) d.name = m.name;
  if (m.n !== undefined) d.n = m.n;
  if (m.p !== undefined) d.p = m.p;
  if (m.k !== undefined) d.k = m.k;
  if (m.microGuarantees !== undefined) d.micro_guarantees = m.microGuarantees;
  if (m.categories !== undefined) d.categories = m.categories;
  if (m.formulaSuffix !== undefined) d.formula_suffix = m.formulaSuffix;
  if (m.minQuantity !== undefined) d.min_quantity = m.minQuantity;
  if (m.maxQuantity !== undefined) d.max_quantity = m.maxQuantity;
  if (m.isPremiumLine !== undefined) d.is_premium_line = m.isPremiumLine;
  if (m.ativo !== undefined) d.ativo = m.ativo;
  if (m.availableInCalculatorWithoutPriceList !== undefined)
    d.available_in_calculator_without_price_list = m.availableInCalculatorWithoutPriceList;
  return d;
}

function mapMicro(data: Record<string, unknown>): MicroMaterial {
  return {
    id: data.id,
    organizationId: data.organization_id,
    code: data.code,
    name: data.name,
    n: Number(data.n) || 0,
    p: Number(data.p) || 0,
    k: Number(data.k) || 0,
    microGuarantees: data.micro_guarantees || [],
    categories: data.categories || [],
    formulaSuffix: data.formula_suffix,
    minQuantity: data.min_quantity ? Number(data.min_quantity) : 0,
    maxQuantity: data.max_quantity ? Number(data.max_quantity) : 0,
    isPremiumLine: data.is_premium_line || false,
    ativo: data.ativo !== false,
    availableInCalculatorWithoutPriceList: data.available_in_calculator_without_price_list || false,
  } as MicroMaterial;
}

// ============================================================
// FINISHED PRODUCTS
// ============================================================
export async function getFinishedProducts(): Promise<FinishedProduct[]> {
  const { data, error } = await supabase.from('finished_products').select('*').order('name');
  if (error || !data) return emptyOnError(error, 'getFinishedProducts');
  return data.map((d) => ({
    id: d.id,
    code: d.code,
    name: d.name,
    description: d.description,
    price: d.price ? Number(d.price) : undefined,
    minQuantity: d.min_quantity ? Number(d.min_quantity) : 0,
  }));
}

export async function createFinishedProduct(
  product: Omit<FinishedProduct, 'id'>
): Promise<FinishedProduct> {
  const { data, error } = await supabase
    .from('finished_products')
    .insert({
      code: product.code,
      name: product.name,
      description: product.description,
      price: product.price,
      min_quantity: product.minQuantity || 0,
    })
    .select()
    .single();
  if (error) throw error;
  return {
    id: data.id,
    code: data.code,
    name: data.name,
    description: data.description,
    price: data.price ? Number(data.price) : undefined,
    minQuantity: data.min_quantity ? Number(data.min_quantity) : 0,
  };
}

export async function updateFinishedProduct(
  id: string,
  product: Partial<FinishedProduct>
): Promise<void> {
  const { error } = await supabase
    .from('finished_products')
    .update({
      code: product.code,
      name: product.name,
      description: product.description,
      price: product.price,
      min_quantity: product.minQuantity,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);
  if (error) throw error;
}

export async function deleteFinishedProduct(id: string): Promise<void> {
  const { error } = await supabase.from('finished_products').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// UNIFIED PRODUCT HELPERS
// ============================================================
export async function getUnifiedProducts(): Promise<UnifiedProduct[]> {
  const [macros, micros, finished] = await Promise.all([
    getMacroMaterials(),
    getMicroMaterials(),
    getFinishedProducts(),
  ]);

  const unified: UnifiedProduct[] = [
    ...macros.map((m) => ({
      id: m.id,
      type: 'macro' as NutrientType,
      name: m.name,
      code: m.code || '',
      minQuantity: m.minQuantity || 0,
      maxQuantity: m.maxQuantity || 0,
      categories: m.categories || [],
      n: m.n,
      p: m.p,
      k: m.k,
      s: m.s,
      ca: m.ca,
      microGuarantees: m.microGuarantees,
      brandId: m.brandId,
      formulaSuffix: m.formulaSuffix,
      isPremiumLine: m.isPremiumLine,
      availableInCalculatorWithoutPriceList: m.availableInCalculatorWithoutPriceList,
      extraLoadingLocationIds: m.extraLoadingLocationIds,
      ativo: m.ativo !== false,
    })),
    ...micros.map((m) => ({
      id: m.id,
      type: 'micro' as NutrientType,
      name: m.name,
      code: m.code || '',
      minQuantity: m.minQuantity || 0,
      maxQuantity: m.maxQuantity || 0,
      categories: m.categories || [],
      n: m.n || 0,
      p: m.p || 0,
      k: m.k || 0,
      microGuarantees: m.microGuarantees,
      formulaSuffix: m.formulaSuffix,
      isPremiumLine: m.isPremiumLine,
      availableInCalculatorWithoutPriceList: m.availableInCalculatorWithoutPriceList,
      extraLoadingLocationIds: m.extraLoadingLocationIds,
      ativo: m.ativo !== false,
    })),
    ...finished.map((f) => ({
      id: f.id,
      type: 'finished' as NutrientType,
      name: f.name,
      code: f.code || '',
      minQuantity: f.minQuantity || 0,
      categories: [],
      description: f.description,
      price: f.price,
    })),
  ];
  return unified;
}

export async function saveUnifiedProduct(p: Partial<UnifiedProduct>, id?: string): Promise<string> {
  if (p.type === 'macro') {
    const macroData = {
      name: p.name!,
      code: p.code,
      minQuantity: p.minQuantity,
      maxQuantity: p.maxQuantity,
      categories: p.categories || [],
      n: p.n || 0,
      p: p.p || 0,
      k: p.k || 0,
      s: p.s || 0,
      ca: p.ca || 0,
      microGuarantees: p.microGuarantees || [],
      brandId: p.brandId,
      formulaSuffix: p.formulaSuffix,
      isPremiumLine: p.isPremiumLine,
    };
    const productId = await saveCatalogMaterialAtomically(
      'macro',
      id,
      {
        code: macroData.code,
        name: macroData.name,
        min_quantity: macroData.minQuantity,
        max_quantity: macroData.maxQuantity,
        categories: macroData.categories,
        n: macroData.n,
        p: macroData.p,
        k: macroData.k,
        s: macroData.s,
        ca: macroData.ca,
        micro_guarantees: macroData.microGuarantees,
        brand_id: macroData.brandId || null,
        formula_suffix: macroData.formulaSuffix || null,
        is_premium_line: Boolean(macroData.isPremiumLine),
      },
      Boolean(p.availableInCalculatorWithoutPriceList),
      p.extraLoadingLocationIds || []
    );
    if (id) await syncProductToPriceLists(id, macroData, 'macro');
    return productId;
  } else if (p.type === 'micro') {
    const microData = {
      name: p.name!,
      code: p.code,
      minQuantity: p.minQuantity,
      maxQuantity: p.maxQuantity,
      categories: p.categories || [],
      n: p.n || 0,
      p: p.p || 0,
      k: p.k || 0,
      microGuarantees: p.microGuarantees || [],
      formulaSuffix: p.formulaSuffix,
      isPremiumLine: p.isPremiumLine,
    };
    const productId = await saveCatalogMaterialAtomically(
      'micro',
      id,
      {
        code: microData.code,
        name: microData.name,
        min_quantity: microData.minQuantity,
        max_quantity: microData.maxQuantity,
        categories: microData.categories,
        n: microData.n,
        p: microData.p,
        k: microData.k,
        micro_guarantees: microData.microGuarantees,
        formula_suffix: microData.formulaSuffix || null,
        is_premium_line: Boolean(microData.isPremiumLine),
      },
      Boolean(p.availableInCalculatorWithoutPriceList),
      p.extraLoadingLocationIds || []
    );
    if (id) await syncProductToPriceLists(id, microData, 'micro');
    return productId;
  } else if (p.type === 'finished') {
    const finishedData = {
      name: p.name!,
      code: p.code!,
      minQuantity: p.minQuantity,
      description: p.description,
      price: p.price,
    };
    if (id) {
      await updateFinishedProduct(id, finishedData);
      return id;
    }
    return (await createFinishedProduct(finishedData as any)).id;
  }
  throw new Error('Tipo de produto inválido.');
}

/**
 * Exclui o produto. Macro ou micro usado em lista de preço, batida salva ou
 * precificação é desativado em vez de apagado (decisão no banco).
 */
export async function deleteUnifiedProduct(
  id: string,
  type: NutrientType
): Promise<'excluido' | 'desativado'> {
  if (type === 'macro' || type === 'micro') {
    const { data, error } = await supabase.rpc('excluir_ou_desativar_produto', {
      p_tipo: type,
      p_id: id,
    });
    if (error) throw error;
    return data === 'desativado' ? 'desativado' : 'excluido';
  }
  if (type === 'finished') await deleteFinishedProduct(id);
  return 'excluido';
}

/** Em quantas listas de preço, batidas e precificações cada matéria-prima aparece. */
export async function getProductUsage(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc('uso_produtos');
  if (error) throw error;
  return Object.fromEntries(
    ((data || []) as { produto_id: string; usos: number }[]).map((row) => [
      row.produto_id,
      Number(row.usos) || 0,
    ])
  );
}

export async function updateProductActiveStatus(
  id: string,
  type: Extract<NutrientType, 'macro' | 'micro'>,
  ativo: boolean
): Promise<void> {
  const table = type === 'macro' ? 'macro_materials' : 'micro_materials';
  const { error } = await supabase
    .from(table)
    .update({ ativo, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

// ============================================================
// INCOMPATIBILITY RULES
// ============================================================
export async function getIncompatibilityRules(): Promise<IncompatibilityRule[]> {
  const { data, error } = await supabase
    .from('incompatibility_rules')
    .select('*')
    .order('created_at');
  if (error || !data) return emptyOnError(error, 'getIncompatibilityRules');
  return data.map((d) => ({
    id: d.id,
    materialAId: d.material_a_id,
    materialBId: d.material_b_id,
    materialAName: d.material_a_name,
    materialBName: d.material_b_name,
  }));
}

export async function createIncompatibilityRule(
  rule: Omit<IncompatibilityRule, 'id'>
): Promise<IncompatibilityRule> {
  const { data, error } = await supabase
    .from('incompatibility_rules')
    .insert({
      material_a_id: rule.materialAId,
      material_b_id: rule.materialBId,
      material_a_name: rule.materialAName,
      material_b_name: rule.materialBName,
    })
    .select()
    .single();
  if (error) throw error;
  return {
    id: data.id,
    materialAId: data.material_a_id,
    materialBId: data.material_b_id,
    materialAName: data.material_a_name,
    materialBName: data.material_b_name,
  };
}

export async function deleteIncompatibilityRule(id: string): Promise<void> {
  const { error } = await supabase.from('incompatibility_rules').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// PRICE LISTS
// ============================================================
const mapPriceList = (d: any): PriceList => ({
  id: d.id,
  idNumeric: d.id_numeric != null ? Number(d.id_numeric) : undefined,
  organizationId: d.organization_id,
  publicationId: d.publication_id ?? undefined,
  name: d.name,
  branchId: d.branch_id,
  local_carregamento_id: d.local_carregamento_id ?? undefined,
  date: d.date,
  currency: d.currency,
  exchangeRate:
    d.currency === 'USD' ? (d.exchange_rate ? Number(d.exchange_rate) : undefined) : undefined,
  dollarRate:
    d.currency === 'BRL' ? (d.exchange_rate ? Number(d.exchange_rate) : undefined) : undefined,
  macros: d.macros || [],
  micros: d.micros || [],
  arquivadoEm: d.arquivado_em ?? undefined,
});

export interface PriceListPage {
  items: PriceList[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface PriceListPageOptions {
  page?: number;
  pageSize?: number;
  search?: string;
  /** Filtra por local de carregamento. */
  localId?: string;
  /** Filtra pela moeda; listas antigas sem moeda contam como reais. */
  currency?: 'BRL' | 'USD';
  /** true = só arquivadas; false (padrão) = só ativas. */
  archived?: boolean;
}

export async function getPriceLists(): Promise<PriceList[]> {
  const { data, error } = await supabase
    .from('price_lists')
    .select('*')
    .order('created_at', { ascending: false });
  if (error || !data) return emptyOnError(error, 'getPriceLists');
  return data.map(mapPriceList);
}

export async function getPriceListsPage({
  page = 1,
  pageSize = 9,
  search = '',
  localId,
  currency,
  archived = false,
}: PriceListPageOptions = {}): Promise<PriceListPage> {
  const safePage = Math.max(1, Math.trunc(page));
  const safePageSize = Math.min(50, Math.max(1, Math.trunc(pageSize)));
  const normalizedSearch = search.replace(/\s+/g, ' ').trim();
  const from = (safePage - 1) * safePageSize;
  const to = from + safePageSize - 1;

  let query = supabase.from('price_lists').select('*', { count: 'exact' });
  if (/^\d+$/.test(normalizedSearch)) {
    const numericId = Number(normalizedSearch);
    query = query.or(`id_numeric.eq.${numericId},name.ilike.%${normalizedSearch}%`);
  } else if (normalizedSearch) {
    query = query.ilike('name', `%${normalizedSearch}%`);
  }
  query = archived ? query.not('arquivado_em', 'is', null) : query.is('arquivado_em', null);
  if (localId) query = query.eq('local_carregamento_id', localId);
  if (currency === 'USD') query = query.eq('currency', 'USD');
  if (currency === 'BRL') query = query.or('currency.eq.BRL,currency.is.null');

  const { data, error, count } = await query
    .order('id_numeric', { ascending: false })
    .range(from, to);
  if (error) throw error;

  const total = count ?? 0;
  return {
    items: (data || []).map(mapPriceList),
    total,
    page: safePage,
    pageSize: safePageSize,
    totalPages: Math.max(1, Math.ceil(total / safePageSize)),
  };
}

export async function getPriceListsForPdfSelection(): Promise<PriceListPdfSource[]> {
  const { data, error } = await supabase
    .from('price_lists')
    .select('id,id_numeric,publication_id,name,local_carregamento_id,date,currency')
    .is('arquivado_em', null)
    .order('id_numeric', { ascending: false });
  if (error) throw error;
  return (data ?? []).map((item) => ({
    id: item.id,
    idNumeric: item.id_numeric != null ? Number(item.id_numeric) : undefined,
    publicationId: item.publication_id ?? undefined,
    name: item.name,
    localId: item.local_carregamento_id ?? undefined,
    date: item.date,
    currency: item.currency,
  }));
}

export async function getPriceListsByIds(ids: string[]): Promise<PriceList[]> {
  if (ids.length === 0) return [];
  const { data, error } = await supabase.from('price_lists').select('*').in('id', ids);
  if (error) throw error;
  return (data ?? []).map(mapPriceList);
}

export async function createPriceList(pl: Omit<PriceList, 'id'>): Promise<PriceList> {
  const { data, error } = await supabase
    .from('price_lists')
    .insert({
      name: pl.name,
      publication_id: pl.publicationId ?? null,
      branch_id: pl.branchId ?? null,
      local_carregamento_id: pl.local_carregamento_id ?? null,
      date: pl.date,
      currency: pl.currency,
      exchange_rate: pl.currency === 'USD' ? pl.exchangeRate : pl.dollarRate,
      macros: pl.macros,
      micros: pl.micros,
    })
    .select()
    .single();
  if (error) throw error;
  return {
    id: data.id,
    idNumeric: data.id_numeric != null ? Number(data.id_numeric) : undefined,
    organizationId: data.organization_id,
    publicationId: data.publication_id ?? undefined,
    name: data.name,
    branchId: data.branch_id,
    local_carregamento_id: data.local_carregamento_id ?? undefined,
    date: data.date,
    currency: data.currency,
    exchangeRate:
      data.currency === 'USD'
        ? data.exchange_rate
          ? Number(data.exchange_rate)
          : undefined
        : undefined,
    dollarRate:
      data.currency === 'BRL'
        ? data.exchange_rate
          ? Number(data.exchange_rate)
          : undefined
        : undefined,
    macros: data.macros || [],
    micros: data.micros || [],
  };
}

export async function updatePriceList(id: string, pl: Partial<PriceList>): Promise<void> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (pl.name !== undefined) payload.name = pl.name;
  if ('publicationId' in pl) payload.publication_id = pl.publicationId ?? null;
  if (pl.branchId !== undefined) payload.branch_id = pl.branchId;
  if (pl.date !== undefined) payload.date = pl.date;
  if (pl.currency !== undefined) payload.currency = pl.currency;
  if (pl.exchangeRate !== undefined && pl.currency === 'USD')
    payload.exchange_rate = pl.exchangeRate;
  if (pl.dollarRate !== undefined && pl.currency === 'BRL') payload.exchange_rate = pl.dollarRate;
  if (pl.macros !== undefined) payload.macros = pl.macros;
  if (pl.micros !== undefined) payload.micros = pl.micros;
  if ('local_carregamento_id' in pl)
    payload.local_carregamento_id = pl.local_carregamento_id ?? null;
  const { error } = await supabase.from('price_lists').update(payload).eq('id', id);
  if (error) throw error;
}

/**
 * Exclui a lista se nenhuma precificação ou histórico de preço a usou; se já
 * foi usada, o banco arquiva no lugar. Retorna o que aconteceu.
 */
export async function deleteOrArchivePriceList(id: string): Promise<'excluida' | 'arquivada'> {
  const { data, error } = await supabase.rpc('excluir_ou_arquivar_lista_preco', {
    p_list_id: id,
  });
  if (error) throw error;
  return data === 'arquivada' ? 'arquivada' : 'excluida';
}

export async function restorePriceList(id: string): Promise<void> {
  const { error } = await supabase.rpc('restaurar_lista_preco', { p_list_id: id });
  if (error) throw error;
}

export async function countArchivedPriceLists(): Promise<number> {
  const { count, error } = await supabase
    .from('price_lists')
    .select('id', { count: 'exact', head: true })
    .not('arquivado_em', 'is', null);
  if (error) throw error;
  return count ?? 0;
}

// ============================================================
// PRICING RECORDS
// ============================================================
export async function getPricingRecords(userId?: string): Promise<PricingRecord[]> {
  let query = supabase.from('pricing_records').select('*');
  if (userId) query = query.eq('user_id', userId);
  const { data, error } = await query.order('created_at', { ascending: false });
  if (error || !data) return emptyOnError(error, 'getPricingRecords');
  return data.map(mapPricingRecord);
}

/**
 * Precificações na fila de aprovação: aprovação pendente ou exclusão pendente
 * (o banco já limita ao que o usuário pode ver). Evita carregar todo o histórico.
 */
export async function getApprovalQueuePricings(): Promise<PricingRecord[]> {
  const { data, error } = await supabase
    .from('pricing_records')
    .select('*')
    .neq('status', 'Excluída')
    .or('approval_status.eq.Pendente,deletion_request->>status.eq.Pendente')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data || []).map(mapPricingRecord);
}

export async function createPricingRecord(
  record: Omit<PricingRecord, 'id'>
): Promise<PricingRecord> {
  const { data, error } = await supabase
    .from('pricing_records')
    .insert(pricingRecordToDb(record))
    .select()
    .single();
  if (error) throw error;
  return mapPricingRecord(data);
}

export async function updatePricingRecord(
  id: string,
  record: Partial<PricingRecord>
): Promise<void> {
  const { error } = await supabase
    .from('pricing_records')
    .update({ ...pricingRecordToDb(record as any), updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

export async function deletePricingRecord(id: string): Promise<void> {
  const { error } = await supabase.from('pricing_records').delete().eq('id', id);
  if (error) throw error;
}

export async function saveProfitabilityToCalc(
  pricingRecordId: string,
  calcIndex: number,
  analysis: ProfitabilityAnalysis
): Promise<void> {
  const { error } = await supabase.rpc('save_profitability_analysis', {
    p_pricing_record_id: pricingRecordId,
    p_calculation_index: calcIndex,
    p_analysis: analysis,
  });
  if (error) throw error;
}

const EMPTY_PRICING_SUMMARY: PricingRecord['summary'] = {
  totalWeight: 0,
  baseCost: 0,
  basePrice: 0,
  interestValue: 0,
  taxValue: 0,
  commissionValue: 0,
  freightValue: 0,
  finalPrice: 0,
  totalSaleValue: 0,
  resultingN: 0,
  resultingP: 0,
  resultingK: 0,
  resultingS: 0,
  resultingCa: 0,
  resultingMicros: {},
};
const FREE_PRODUCTS_FORMULA_LABEL = 'Produtos Livres';
type CalculationDbInput =
  | Partial<NonNullable<PricingRecord['calculations']>[number]>
  | null
  | undefined;

const parseFiniteNumber = (value: unknown, fallback = 0) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export const normalizeCalculationForDb = (calc: CalculationDbInput) => {
  const macros = Array.isArray(calc?.macros) ? calc.macros : [];
  const micros = Array.isArray(calc?.micros) ? calc.micros : [];
  const materials = [...macros, ...micros];
  const hasMaterials = materials.length > 0;
  const calculatedTotalWeight = materials.reduce(
    (sum, item) => sum + parseFiniteNumber(item?.quantity),
    0
  );
  const calculatedBaseCost = materials.reduce(
    (sum, item) =>
      sum + (parseFiniteNumber(item?.quantity) / 1000) * parseFiniteNumber(item?.price),
    0
  );
  const totalWeight = hasMaterials
    ? calculatedTotalWeight
    : parseFiniteNumber(calc?.summary?.totalWeight);
  const baseCost = hasMaterials ? calculatedBaseCost : parseFiniteNumber(calc?.summary?.baseCost);

  return {
    ...calc,
    formula:
      typeof calc?.formula === 'string' && calc.formula.trim().length > 0
        ? calc.formula
        : FREE_PRODUCTS_FORMULA_LABEL,
    macros,
    micros,
    summary: {
      ...EMPTY_PRICING_SUMMARY,
      ...(calc?.summary || {}),
      totalWeight,
      baseCost,
      finalPrice: parseFiniteNumber(calc?.summary?.finalPrice, baseCost),
    },
  };
};

export const normalizeCalculationsForDb = (calculations?: PricingRecord['calculations']) =>
  Array.isArray(calculations) ? calculations.map((calc) => normalizeCalculationForDb(calc)) : [];

function pricingRecordToDb(r: Partial<PricingRecord>) {
  const d: Record<string, unknown> = {};
  if (r.userId !== undefined) d.user_id = r.userId;
  if (r.userName !== undefined) d.user_name = r.userName;
  if (r.userCode !== undefined) d.user_code = r.userCode;
  if (r.date !== undefined) d.date = r.date;
  if (r.modo_calculo !== undefined) d.modo_calculo = r.modo_calculo;
  if (r.status !== undefined) d.status = r.status;
  if (r.approvalStatus !== undefined) d.approval_status = r.approvalStatus;
  if (r.macros !== undefined) d.macros = r.macros;
  if (r.micros !== undefined) d.micros = r.micros;
  if (r.factors !== undefined) d.factors = r.factors;
  if (r.summary !== undefined) d.summary = r.summary;
  if (r.calculations !== undefined) d.calculations = normalizeCalculationsForDb(r.calculations);
  if (r.history !== undefined) d.history = r.history;
  if (r.commercialObservation !== undefined) d.commercial_observation = r.commercialObservation;
  if (r.transferToUserId !== undefined) d.transfer_to_user_id = r.transferToUserId;
  if (r.transferToUserName !== undefined) d.transfer_to_user_name = r.transferToUserName;
  if (r.deletionRequest !== undefined) d.deletion_request = r.deletionRequest;
  if (r.rejectionObservation !== undefined) d.rejection_observation = r.rejectionObservation;
  // A região só vai no cadastro; depois muda apenas pela transferência.
  if (r.regionId !== undefined) d.region_id = r.regionId || null;
  return d;
}

/**
 * Formats a numeric COD into a string like 1, 2, 3
 */
export function formatPricingCod(cod?: number): string {
  if (!cod) return '---';
  return String(cod);
}

export function mapPricingRecord(d: Record<string, unknown>): PricingRecord {
  return {
    id: d.id,
    organizationId: d.organization_id,
    cod: d.cod,
    formattedCod: formatPricingCod(d.cod as number),
    userId: d.user_id,
    userName: d.user_name,
    userCode: d.user_code,
    date: d.date,
    modo_calculo: d.modo_calculo as PricingRecord['modo_calculo'],
    status: d.status,
    approvalStatus: d.approval_status,
    macros: d.macros || [],
    micros: d.micros || [],
    factors: d.factors || {},
    summary: d.summary || {},
    calculations: d.calculations || [],
    history: d.history || [],
    commercialObservation: d.commercial_observation,
    transferToUserId: d.transfer_to_user_id,
    transferToUserName: d.transfer_to_user_name,
    deletionRequest: d.deletion_request,
    rejectionObservation: d.rejection_observation,
    regionId: (d.region_id as string | null) ?? null,
  } as PricingRecord;
}

export async function transferPricingRecord(
  id: string,
  targetUserId: string,
  targetUserName: string,
  currentUser: User
): Promise<void> {
  const historyEntry: PricingHistoryEntry = {
    date: new Date().toISOString(),
    userId: currentUser.id,
    userName: currentUser.name,
    action: `Transferência iniciada para ${targetUserName}`,
  };

  const { data: pricing, error: fetchError } = await supabase
    .from('pricing_records')
    .select('history')
    .eq('id', id)
    .single();
  if (fetchError) throw fetchError;

  const newHistory = [...(pricing.history || []), historyEntry];

  const { error } = await supabase
    .from('pricing_records')
    .update({
      transfer_to_user_id: targetUserId,
      transfer_to_user_name: targetUserName,
      history: newHistory,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) throw error;

  // Create notification for target user
  await createNotification({
    userId: targetUserId,
    title: 'Nova Transferência de Precificação',
    message: `${currentUser.name} enviou uma precificação para você aceitar.`,
    date: new Date().toISOString(),
    read: false,
    type: 'pricing_transfer',
    dataId: id,
  });
}

export async function acceptPricingTransfer(id: string, user: User): Promise<void> {
  const historyEntry: PricingHistoryEntry = {
    date: new Date().toISOString(),
    userId: user.id,
    userName: user.name,
    action: `Transferência aceita por ${user.name}`,
  };

  const { data: pricing, error: fetchError } = await supabase
    .from('pricing_records')
    .select('history')
    .eq('id', id)
    .single();
  if (fetchError) throw fetchError;

  const newHistory = [...(pricing.history || []), historyEntry];

  const { error } = await supabase
    .from('pricing_records')
    .update({
      user_id: user.id,
      user_name: user.name,
      user_code: user.nickname,
      transfer_to_user_id: null,
      transfer_to_user_name: null,
      history: newHistory,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) throw error;
}

// ============================================================
// SAVED FORMULAS
// ============================================================

import { SavedFormula } from '../types';

/**
 * Batidas salvas. Por padrão não traz as arquivadas, que só aparecem na aba
 * "Arquivadas" de Batidas Salvas.
 */
export async function getSavedFormulas(
  options: { includeArchived?: boolean } = {}
): Promise<SavedFormula[]> {
  const { data, error } = await supabase
    .from('saved_formulas')
    .select('*')
    .order('id_numeric', { ascending: true, nullsFirst: false });
  if (error || !data) return emptyOnError(error, 'getSavedFormulas');
  return data
    .map((d) => ({
      id: d.id,
      organizationId: d.organization_id,
      id_numeric: d.id_numeric != null ? Number(d.id_numeric) : undefined,
      userId: d.user_id,
      userName: d.user_name,
      name: d.name,
      date: d.date,
      targetFormula: d.target_formula,
      category: d.category as SavedFormula['category'],
      targetCa: d.target_ca != null ? Number(d.target_ca) : undefined,
      targetS: d.target_s != null ? Number(d.target_s) : undefined,
      targetMicros: (d.target_micros as Record<string, number> | null) || undefined,
      macros: d.macros || [],
      micros: d.micros || [],
      local_carregamento_id: d.local_carregamento_id as string | undefined,
      arquivadaEm: (d.arquivada_em as string | null) || undefined,
    }))
    .filter((formula) => options.includeArchived || !formula.arquivadaEm);
}

export async function createSavedFormula(formula: Omit<SavedFormula, 'id'>): Promise<SavedFormula> {
  // Validate that userId is a valid UUID (Supabase expects UUID for user_id column)
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const validUserId = formula.userId && uuidRegex.test(formula.userId) ? formula.userId : null;

  const { data, error } = await supabase
    .from('saved_formulas')
    .insert({
      user_id: validUserId,
      user_name: formula.userName,
      name: formula.name,
      date: formula.date,
      target_formula: formula.targetFormula,
      category: formula.category ?? 'all',
      target_ca: formula.targetCa ?? null,
      target_s: formula.targetS ?? null,
      target_micros: formula.targetMicros ?? {},
      macros: formula.macros,
      micros: formula.micros,
    })
    .select()
    .single();
  if (error) {
    console.error('[createSavedFormula] Supabase error:', error);
    throw error;
  }
  return {
    id: data.id,
    id_numeric: data.id_numeric != null ? Number(data.id_numeric) : undefined,
    userId: data.user_id,
    userName: data.user_name,
    name: data.name,
    date: data.date,
    targetFormula: data.target_formula,
    category: data.category as SavedFormula['category'],
    targetCa: data.target_ca != null ? Number(data.target_ca) : undefined,
    targetS: data.target_s != null ? Number(data.target_s) : undefined,
    targetMicros: (data.target_micros as Record<string, number> | null) || undefined,
    macros: data.macros || [],
    micros: data.micros || [],
    local_carregamento_id: data.local_carregamento_id as string | undefined,
  };
}

export async function updateSavedFormula(
  id: string,
  formula: Partial<SavedFormula>
): Promise<void> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (formula.name !== undefined) payload.name = formula.name;
  if (formula.date !== undefined) payload.date = formula.date;
  if (formula.targetFormula !== undefined) payload.target_formula = formula.targetFormula;
  if (formula.category !== undefined) payload.category = formula.category;
  if (formula.targetCa !== undefined) payload.target_ca = formula.targetCa;
  if (formula.targetS !== undefined) payload.target_s = formula.targetS;
  if (formula.targetMicros !== undefined) payload.target_micros = formula.targetMicros;
  if (formula.macros !== undefined) payload.macros = formula.macros;
  if (formula.micros !== undefined) payload.micros = formula.micros;

  const { error } = await supabase.from('saved_formulas').update(payload).eq('id', id);
  if (error) {
    console.error('[updateSavedFormula] Supabase error:', error);
    throw error;
  }
}

export async function deleteSavedFormula(id: string): Promise<void> {
  const { error } = await supabase.from('saved_formulas').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// GOALS
// ============================================================
export async function getGoals(userId?: string): Promise<Goal[]> {
  let query = supabase.from('goals').select('*, regions(name)');
  if (userId) query = query.eq('user_id', userId);
  const { data, error } = await query.order('created_at', { ascending: false });
  if (error || !data) return emptyOnError(error, 'getGoals');
  return data.map((d) => ({
    id: d.id,
    organizationId: d.organization_id,
    userId: d.user_id,
    userName: d.user_name,
    type: d.type,
    targetValue: Number(d.target_value),
    month: d.month,
    year: d.year,
    status: d.status,
    regionId: d.region_id ?? null,
    regionName: (d.regions as { name?: string } | null)?.name,
  }));
}

export async function createGoal(goal: Omit<Goal, 'id'>): Promise<Goal> {
  const { data, error } = await supabase
    .from('goals')
    .insert({
      user_id: goal.userId,
      user_name: goal.userName,
      type: goal.type,
      target_value: goal.targetValue,
      month: goal.month,
      year: goal.year,
      status: goal.status,
      region_id: goal.regionId ?? null,
    })
    .select()
    .single();
  if (error?.code === '23505') {
    throw new Error('Já existe meta para esta região neste mês.');
  }
  if (error?.code === '42501') {
    throw new Error('Você não tem permissão para criar meta nesta região.');
  }
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    userName: data.user_name,
    type: data.type,
    targetValue: Number(data.target_value),
    month: data.month,
    year: data.year,
    status: data.status,
    regionId: data.region_id ?? null,
  };
}

export async function updateGoal(id: string, goal: Partial<Goal>): Promise<void> {
  const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (goal.status !== undefined) payload.status = goal.status;
  if (goal.targetValue !== undefined) payload.target_value = goal.targetValue;
  if (goal.type !== undefined) payload.type = goal.type;
  if (goal.month !== undefined) payload.month = goal.month;
  if (goal.year !== undefined) payload.year = goal.year;
  if (goal.userId !== undefined) payload.user_id = goal.userId;
  if (goal.userName !== undefined) payload.user_name = goal.userName;
  const { error } = await supabase.from('goals').update(payload).eq('id', id);
  if (error) throw error;
}

export async function deleteGoal(id: string): Promise<void> {
  const { error } = await supabase.from('goals').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// NOTIFICATIONS
// ============================================================
// ============================================================
// NOTIFICATIONS
// ============================================================
export async function getNotifications(userId?: string): Promise<Notification[]> {
  let query = supabase.from('notifications').select('*').order('created_at', { ascending: false });

  if (userId) {
    // Busca notificações do usuário OU globais (onde user_id é null)
    query = query.or(`user_id.eq.${userId},user_id.is.null`);
  }

  const { data, error } = await query;
  if (error || !data) return emptyOnError(error, 'getNotifications');
  return data.map((d) => ({
    id: d.id,
    userId: d.user_id,
    title: d.title,
    message: d.message,
    date: d.date,
    read: d.read,
    type: d.type,
    dataId: d.data_id,
  }));
}

export async function createNotification(
  notification: Omit<Notification, 'id'>
): Promise<Notification> {
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const validUserId =
    notification.userId && uuidRegex.test(notification.userId) ? notification.userId : null;
  const validDataId =
    notification.dataId && uuidRegex.test(notification.dataId) ? notification.dataId : null;

  if (!validUserId) throw new Error('Destinatário inválido para notificação.');

  const { data, error } = await supabase.rpc('send_notification', {
    p_user_id: validUserId,
    p_type: notification.type,
    p_group_type: notification.type === 'pricing_transfer' ? 'TRANSFER' : 'SYSTEM',
    p_title: notification.title,
    p_message: notification.message,
    p_action_url:
      notification.actionUrl ??
      defaultNotificationUrl({
        type: notification.type,
        title: notification.title,
        data_id: validDataId,
      }),
    p_data_id: validDataId,
    p_metadata: validDataId ? { entityId: validDataId } : null,
  });
  if (error) throw error;
  return {
    id: data.id,
    userId: data.user_id,
    title: data.title,
    message: data.message,
    date: data.date,
    read: data.read,
    type: data.type,
    dataId: data.data_id,
  };
}

export async function markNotificationsAsRead(notificationIds: string[]): Promise<void> {
  if (!notificationIds || notificationIds.length === 0) return;
  const { error } = await supabase
    .from('notifications')
    .update({ read: true })
    .in('id', notificationIds);
  if (error) throw error;
}

export async function deleteAllNotifications(userId: string): Promise<void> {
  // Deleta apenas as notificações privadas do usuário.
  // Notificações globais (null) permanecem ou poderiam ser marcadas como lidas se necessário.
  const { error } = await supabase.from('notifications').delete().eq('user_id', userId);
  if (error) throw error;
}

// ============================================================
// PASSWORD RECOVERY
// ============================================================

/**
 * Simulates a password reset request.
 * Since we don't have an email server configured yet, this will just check if user exists.
 */
export async function requestPasswordReset(
  email: string
): Promise<{ success: boolean; message: string }> {
  const user = await getUserByEmail(email);
  if (!user) {
    return { success: false, message: 'Usuário não encontrado.' };
  }

  // In a real scenario, here we would generate a token and send an email via Supabase Edge Functions
  // For now, we simulate success
  return {
    success: true,
    message: 'Um link de recuperação foi enviado para o seu e-mail (Simulado).',
  };
}

// ============================================================
// FERTIGRAN P COMPARISONS
// ============================================================

export async function getFertigranPFormulas(): Promise<FertigranPFormula[]> {
  const { data, error } = await supabase.from('fertigran_p_formulas').select('*').eq('ativo', true);
  if (error) throw error;
  return data || [];
}

export async function saveComparisonHistory(
  history: Omit<ComparisonHistory, 'id' | 'created_at'>
): Promise<ComparisonHistory> {
  const { data, error } = await supabase
    .from('comparison_history')
    .insert([history])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function getComparisonHistory(userId: string): Promise<ComparisonHistory[]> {
  const { data, error } = await supabase
    .from('comparison_history')
    .select('*')
    .eq('usuario_id', userId)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return data || [];
}

// ============================================================
// COMPATIBILITY CATEGORIES
// ============================================================

export async function getCompatibilityCategories(): Promise<CompatibilityCategory[]> {
  const { data, error } = await supabase
    .from('compatibility_categories')
    .select('*')
    .eq('ativo', true)
    .order('ordem', { ascending: true });
  if (error) throw error;
  return data || [];
}

export async function createCompatibilityCategory(
  category: Omit<CompatibilityCategory, 'id' | 'created_at' | 'updated_at'>
): Promise<CompatibilityCategory> {
  const { data, error } = await supabase
    .from('compatibility_categories')
    .insert([category])
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function updateCompatibilityCategory(
  id: string,
  category: Partial<CompatibilityCategory>
): Promise<CompatibilityCategory> {
  const { data, error } = await supabase
    .from('compatibility_categories')
    .update({ ...category, updated_at: new Date().toISOString() })
    .eq('id', id)
    .select()
    .single();
  if (error) throw error;
  return data;
}

export async function deleteCompatibilityCategory(id: string): Promise<void> {
  const { data, error } = await supabase
    .from('compatibility_categories')
    .update({ ativo: false, updated_at: new Date().toISOString() })
    .eq('id', id);
  if (error) throw error;
}

// ============================================================
// MANAGEMENT REPORTS - UNIDADES (usa tabela branches como fonte única)
// ============================================================
export async function getMgmtUnidades(): Promise<Unidade[]> {
  const { data, error } = await supabase.from('branches').select('*').order('id_numeric');
  if (error || !data) return emptyOnError(error, 'getMgmtUnidades');
  return data.map(
    (b: Record<string, unknown>) =>
      ({
        id: b.id,
        id_numeric: b.id_numeric,
        nome: b.name,
        ativo: b.ativo ?? true,
        ordem_exibicao: b.id_numeric ?? 0,
      }) as Unidade
  );
}

export async function upsertMgmtUnidade(u: Unidade): Promise<void> {
  const { error } = await supabase
    .from('branches')
    .upsert({ id: u.id, name: u.nome, ativo: u.ativo }, { onConflict: 'id' });
  if (error) throw error;
}

export async function deleteMgmtUnidade(id: string): Promise<void> {
  const { error } = await supabase.from('branches').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// MANAGEMENT REPORTS - CATEGORIAS
// ============================================================
export async function getMgmtCategorias(): Promise<Categoria[]> {
  const { data, error } = await supabase.from('management_categorias').select('*').order('ordem');
  if (error || !data) return emptyOnError(error, 'getMgmtCategorias');
  return data;
}

export async function upsertMgmtCategoria(c: Categoria): Promise<void> {
  const { error } = await supabase.from('management_categorias').upsert(
    {
      id: c.id,
      nome: c.nome,
      ordem: c.ordem,
      visivel_capa: c.visivel_capa ?? true,
    },
    { onConflict: 'id' }
  );
  if (error) throw error;
}

export async function deleteMgmtCategoria(id: string): Promise<void> {
  const { error } = await supabase.from('management_categorias').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// MANAGEMENT REPORTS - INDICADORES
// ============================================================
export async function getMgmtIndicadores(): Promise<Indicador[]> {
  const { data, error } = await supabase.from('management_indicadores').select('*').order('ordem');
  if (error || !data) return emptyOnError(error, 'getMgmtIndicadores');
  return data;
}

export async function upsertMgmtIndicador(i: Indicador): Promise<void> {
  const { error } = await supabase.from('management_indicadores').upsert(i, { onConflict: 'id' });
  if (error) throw error;
}

export async function deleteMgmtIndicador(id: string): Promise<void> {
  const { error } = await supabase.from('management_indicadores').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// MANAGEMENT REPORTS - LANÇAMENTOS
// ============================================================
export async function getMgmtLancamentos(filters?: {
  data?: string;
  unidade_id?: string;
}): Promise<Lancamento[]> {
  let query = supabase.from('management_lancamentos').select('*');
  if (filters?.data) query = query.eq('data', filters.data);
  if (filters?.unidade_id) query = query.eq('unidade_id', filters.unidade_id);
  const { data, error } = await query;
  if (error || !data) return emptyOnError(error, 'getMgmtLancamentos');
  return data;
}

export async function upsertMgmtLancamentos(lancamentos: Partial<Lancamento>[]): Promise<void> {
  const now = new Date().toISOString();
  const rows = lancamentos.map((l) => ({ ...l, updated_at: now }));
  const { error } = await supabase
    .from('management_lancamentos')
    .upsert(rows, { onConflict: 'id' });
  if (error) throw error;
}

export async function deleteMgmtLancamento(id: string): Promise<void> {
  const { error } = await supabase.from('management_lancamentos').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// MANAGEMENT REPORTS - METAS
// ============================================================
export async function getMgmtMetas(): Promise<MetaMensal[]> {
  const { data, error } = await supabase.from('management_metas').select('*');
  if (error || !data) return emptyOnError(error, 'getMgmtMetas');
  return data;
}

export async function upsertMgmtMeta(m: MetaMensal): Promise<void> {
  const { error } = await supabase.from('management_metas').upsert(m, { onConflict: 'id' });
  if (error) throw error;
}

export async function deleteMgmtMeta(id: string): Promise<void> {
  const { error } = await supabase.from('management_metas').delete().eq('id', id);
  if (error) throw error;
}

// ============================================================
// MANAGEMENT REPORTS - CONFIGURAÇÕES DE INDICADORES
// ============================================================
export async function getMgmtConfigs(): Promise<ConfiguracaoIndicador[]> {
  const { data, error } = await supabase.from('management_configs').select('*');
  if (error || !data) return emptyOnError(error, 'getMgmtConfigs');
  return data;
}

export async function upsertMgmtConfig(c: ConfiguracaoIndicador): Promise<void> {
  const { error } = await supabase.from('management_configs').upsert(
    {
      unidade_id: c.unidade_id,
      indicador_id: c.indicador_id,
      nome_personalizado: c.nome_personalizado,
      visivel: c.visivel,
    },
    { onConflict: 'unidade_id,indicador_id' }
  );
  if (error) throw error;
}

export async function deleteMgmtConfig(unidade_id: string, indicador_id: string): Promise<void> {
  const { error } = await supabase
    .from('management_configs')
    .delete()
    .eq('unidade_id', unidade_id)
    .eq('indicador_id', indicador_id);
  if (error) throw error;
}

// ============================================================
// MANAGEMENT REPORTS - DIAS ÚTEIS
// ============================================================
export async function getMgmtDiasUteis(): Promise<DiasUteisMes[]> {
  const { data, error } = await supabase.from('management_dias_uteis').select('*');
  if (error || !data) return emptyOnError(error, 'getMgmtDiasUteis');
  return data;
}

export async function upsertMgmtDiasUteis(d: DiasUteisMes): Promise<void> {
  const { error } = await supabase
    .from('management_dias_uteis')
    .upsert(d, { onConflict: 'unidade_id,ano,mes' });
  if (error) throw error;
}

export async function deleteMgmtDiasUteis(
  unidade_id: string,
  ano: number,
  mes: number
): Promise<void> {
  const { error } = await supabase
    .from('management_dias_uteis')
    .delete()
    .eq('unidade_id', unidade_id)
    .eq('ano', ano)
    .eq('mes', mes);
  if (error) throw error;
}

/** Toneladas fechadas e aprovadas por região no mês (soma feita no banco). */
export async function getRealizadoMetasRegiao(
  year: number,
  month: number
): Promise<Map<string, number>> {
  const { data, error } = await supabase.rpc('realizado_metas_regiao', {
    p_ano: year,
    p_mes: month,
  });
  if (error) throw error;
  return new Map(
    ((data || []) as Array<{ region_id: string; toneladas: number | string }>).map((row) => [
      row.region_id,
      Number(row.toneladas) || 0,
    ])
  );
}
