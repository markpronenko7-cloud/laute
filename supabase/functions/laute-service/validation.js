
import { languages, local, maxBytes, types, validContact } from './settings.js';

export const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);
export const format = (text, args) => text.replace(/\{(hours|channel)\}/g, (_, key) => args[key] ?? '');
export const fieldLimits = { name: 140, store: 350, date: 10, brand: 60, otherBrand: 120, model: 160, reason: 50, description: 4000 };
const string = value => typeof value === 'string' ? value.trim() : '';

export class ServiceError extends Error {
  constructor(code, field = '', status = 400) {
    super(code);
    this.code = code;
    this.field = field;
    this.status = status;
  }
}

export function sniffType(bytes) {
  const has = (pattern, start = 0) => pattern.every((value, i) => bytes[start + i] === value);
  const at = (offset, end) => String.fromCharCode(...bytes.slice(offset, end));
  if (has([255, 216, 255])) return 'image/jpeg';
  if (has([137, 80, 78, 71, 13, 10, 26, 10])) return 'image/png';
  if (at(0, 4) === 'RIFF' && at(8, 12) === 'WEBP') return 'image/webp';
  if (at(0, 5) === '%PDF-') return 'application/pdf';
  if (at(4, 8) === 'ftyp') {
    const brands = [at(8, 12)];
    for (let i = 16; i + 4 <= Math.min(bytes.length, bytes[3]); i += 4) brands.push(at(i, i + 4));
    if (brands.some(b => /^(heic|heix|hevc|hevx|heis|mif1|msf1)$/.test(b))) return 'image/heic';
    if (brands.includes('qt  ')) return 'video/quicktime';
    if (brands.some(b => /^(iso[2-9m]|mp4[12]|avc1|M4V |MSNV|dash)$/.test(b))) return 'video/mp4';
  }
  return '';
}

export function validateSubmission(config, brands, input, files, now = new Date()) {
  if (!languages.includes(input.lang)) throw new ServiceError('language');
  if (!types.includes(input.type)) throw new ServiceError('type');
  const country = config.countries.find(c => c.active && c.id === input.country);
  if (!country) throw new ServiceError('country');
  const channel = config.channels.find(ch => ch.id === input.channel && country.channels.includes(ch.id));
  if (!channel) throw new ServiceError('channel', 'channel');
  const contact = string(input.contact);
  if (!validContact(contact, channel.rule)) throw new ServiceError('contact', 'contact');
  const form = config.forms[input.type];
  const isMixer = input.type === 'mixer';
  const fields = {};
  const labels = {};
  const photo = files.some(file => file.type.startsWith('image/') && (isMixer ? file.kind === 'product' : file.kind === 'part'));
  const modelUnknown = isMixer && input.fields?.unknownModel === true;
  if (files.length > form.files.count || (!form.fields.find(f => f.id === 'files').enabled && files.length)) throw new ServiceError('files_count', 'files');
  if (files.reduce((sum, file) => sum + file.size, 0) > maxBytes || files.some(f => f.size < 1 || f.size > form.files.mb * 1048576)) throw new ServiceError('files_size', 'files');
  if (files.some(f => !form.files.types.includes(f.type) ||
    !(isMixer ? ['receipt', 'product', 'issue'] : ['part']).includes(f.kind))) throw new ServiceError('files_type', 'files');
  for (const f of form.fields.filter(f => f.enabled)) {
    const value = string(input.fields?.[f.id]);
    labels[f.id] = local(f.label, input.lang);
    if (f.id === 'files') {
      if (f.required && !files.length) throw new ServiceError('required', 'files');
      continue;
    }
    if (value.length > fieldLimits[f.id]) throw new ServiceError('length', f.id);
    if (f.id === 'model') {
      if (modelUnknown && !photo) throw new ServiceError('model_photo', 'files');
      if (modelUnknown) { fields.unknownModel = true; continue; }
      if (!isMixer && !value && photo) continue;
    }
    if (!value && f.required) throw new ServiceError('required', f.id);
    if (value) fields[f.id] = value;
  }
  if (fields.date) {
    const date = new Date(fields.date + 'T00:00:00Z');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fields.date) || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== fields.date || fields.date > now.toISOString().slice(0, 10)) throw new ServiceError('date', 'date');
  }
  const brand = fields.brand && fields.brand !== 'other' && brands.find(b => b.id === fields.brand);
  if (fields.brand && fields.brand !== 'other' && !brand) throw new ServiceError('brand', 'brand');
  if (fields.brand === 'other') {
    fields.otherBrand = string(input.fields?.otherBrand);
    if (fields.otherBrand.length > fieldLimits.otherBrand) throw new ServiceError('length', 'brand');
  }
  const reason = form.reasons?.find(r => r.id === fields.reason && r.active);
  if (fields.reason && !reason) throw new ServiceError('reason', 'reason');
  const confirmation = { success: form.success, hours: config.hours, channel: channel.title };
  return {
    brand_id: brand?.id ?? null,
    snapshot: {
      lang: input.lang, country: country.name, channel: channel.id, channel_title: channel.title, contact,
      fields, labels, brand_name: brand?.name || fields.otherBrand || '',
      reason_title: reason?.label, confirmation
    }
  };
}
