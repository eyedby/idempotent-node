const registry = require('../config/applet-rules.json');
const installation = require('../config/applet-installation.json');

function isRecord(value) {
  return value !== null && typeof value === 'object' &&
    (Object.getPrototypeOf(value) === Object.prototype ||
     Object.getPrototypeOf(value) === null);
}

function resolveInstallation(config = installation, rules = registry) {
  function refuse(reason) {
    return { valid: false, installed: [], reason };
  }
  if (!isRecord(rules) || !isRecord(rules.applets) ||
      Object.values(rules.applets).some(rule => !isRecord(rule) ||
        ['enabled', 'credential_required', 'proof_required'].some(
          key => !Object.hasOwn(rule, key) || typeof rule[key] !== 'boolean'))) {
    return refuse('INVALID_APPLET_REGISTRY');
  }
  const available = Object.keys(rules.applets);
  if (!isRecord(config) || config.schema_version !== '0.1.0' ||
      !Array.isArray(config.selected)) {
    return refuse('INVALID_INSTALLATION_CONFIG');
  }
  if (!['all', 'none', 'selected'].includes(config.mode)) {
    return refuse('INVALID_INSTALLATION_MODE');
  }
  if (config.mode !== 'selected' && config.selected.length) {
    return refuse('CONFLICTING_SELECTION');
  }
  if (config.mode === 'all') return { valid: true, installed: available };
  if (config.mode === 'none') return { valid: true, installed: [] };
  if (Array.from(config.selected).some(name =>
      typeof name !== 'string' || !available.includes(name))) {
    return refuse('UNKNOWN_APPLET');
  }
  return { valid: true, installed: [...new Set(config.selected)] };
}

module.exports = { resolveInstallation, isRecord };
