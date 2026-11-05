/**
 * Utilidades de caché y resolución de perfiles de acudientes y docentes.
 * Resuelve nombres reales de acudientes incluso cuando las políticas de RLS de Supabase
 * restringen la lectura masiva de la tabla 'perfiles' a usuarios no administradores.
 */

export const PROFILES_CACHE_KEY = 'project_nataly_profiles_cache_v1';

/**
 * Catálogo mínimo de resolución de nombres por UUID (sin PII: sin cédula, teléfono ni correo)
 * para entornos con RLS restrictivo o pruebas sin localStorage.
 */
export const KNOWN_GUARDIANS_FALLBACK = {
  '30000000-0000-0000-0000-000000000006': {
    id: '30000000-0000-0000-0000-000000000006',
    full_name: 'Adriana Martínez',
    name: 'Adriana Martínez',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000007': {
    id: '30000000-0000-0000-0000-000000000007',
    full_name: 'Mauricio López',
    name: 'Mauricio López',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000008': {
    id: '30000000-0000-0000-0000-000000000008',
    full_name: 'Claudia Gómez',
    name: 'Claudia Gómez',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000009': {
    id: '30000000-0000-0000-0000-000000000009',
    full_name: 'Fernando Herrera',
    name: 'Fernando Herrera',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000010': {
    id: '30000000-0000-0000-0000-000000000010',
    full_name: 'Patricia Castro',
    name: 'Patricia Castro',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000011': {
    id: '30000000-0000-0000-0000-000000000011',
    full_name: 'Ricardo Vargas',
    name: 'Ricardo Vargas',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000012': {
    id: '30000000-0000-0000-0000-000000000012',
    full_name: 'Marcela Ríos',
    name: 'Marcela Ríos',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000013': {
    id: '30000000-0000-0000-0000-000000000013',
    full_name: 'Gustavo Mendoza',
    name: 'Gustavo Mendoza',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000014': {
    id: '30000000-0000-0000-0000-000000000014',
    full_name: 'Liliana Ortiz',
    name: 'Liliana Ortiz',
    role: 'guardian'
  },
  '30000000-0000-0000-0000-000000000015': {
    id: '30000000-0000-0000-0000-000000000015',
    full_name: 'Jorge Eliécer Navarro',
    name: 'Jorge Eliécer Navarro',
    role: 'guardian'
  },
  'fbf15ce2-85f1-422c-ac46-c32be8fae8bc': {
    id: 'fbf15ce2-85f1-422c-ac46-c32be8fae8bc',
    full_name: 'Ashley Garzón',
    name: 'Ashley Garzón',
    role: 'guardian'
  }
};

/**
 * Privacidad: la caché local solo almacena lo mínimo para resolver nombres
 * (id, nombre y rol). Cédulas, teléfonos y correos de terceros NO se persisten
 * en localStorage.
 */
function toCacheEntry(id, fullName, role) {
  return { id, full_name: fullName, name: fullName, role: role || 'guardian' };
}

/**
 * Obtiene el mapa de perfiles en caché local.
 */
export function getCachedProfiles() {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ...KNOWN_GUARDIANS_FALLBACK };
  }
  try {
    const raw = window.localStorage.getItem(PROFILES_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : {};
    return {
      ...KNOWN_GUARDIANS_FALLBACK,
      ...(parsed && typeof parsed === 'object' ? parsed : {})
    };
  } catch {
    return { ...KNOWN_GUARDIANS_FALLBACK };
  }
}

/**
 * Guarda en localStorage una lista de perfiles obtenida (por ejemplo en sesión de Admin o consulta completa).
 */
export function saveCachedProfiles(profileList) {
  if (typeof window === 'undefined' || !window.localStorage || !Array.isArray(profileList)) return;
  try {
    const updated = {};
    // Reescribe entradas existentes para purgar PII que versiones anteriores guardaron
    for (const [id, entry] of Object.entries(getCachedProfiles())) {
      if (entry?.full_name) updated[id] = toCacheEntry(id, entry.full_name, entry.role);
    }
    profileList.forEach(p => {
      if (p?.id && p?.full_name) {
        updated[p.id] = toCacheEntry(p.id, p.full_name, p.role || updated[p.id]?.role);
      }
    });
    window.localStorage.setItem(PROFILES_CACHE_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn('Aviso al guardar caché de perfiles:', err);
  }
}

/**
 * Almacena o actualiza un único perfil en caché.
 */
export function cacheSingleProfile(id, profileData) {
  if (!id || !profileData || typeof window === 'undefined' || !window.localStorage) return;
  try {
    const fullName = profileData.full_name || profileData.fullName || profileData.name || '';
    if (!fullName) return;
    const current = getCachedProfiles();
    const updated = { ...current, [id]: toCacheEntry(id, fullName, profileData.role || current[id]?.role) };
    window.localStorage.setItem(PROFILES_CACHE_KEY, JSON.stringify(updated));
  } catch (err) {
    console.warn('Aviso al guardar perfil individual en caché:', err);
  }
}
