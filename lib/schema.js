/** Small validator for the enforced JSON Schema subset used by this plugin's tools. */

function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function matchesType(type, value) {
  switch (type) {
    case 'object': return isRecord(value);
    case 'array': return Array.isArray(value);
    case 'string': return typeof value === 'string';
    case 'number': return typeof value === 'number' && Number.isFinite(value);
    case 'integer': return typeof value === 'number' && Number.isInteger(value) && Number.isFinite(value);
    case 'boolean': return typeof value === 'boolean';
    case 'null': return value === null;
    default: return false;
  }
}

/**
 * Validate a value against the subset used here.
 * @returns {string[]} Path-qualified violations; empty means valid.
 */
export function validateJsonSchema(schema, value, path = 'arguments') {
  const errors = [];
  if (Array.isArray(schema.oneOf)) {
    const matches = schema.oneOf.filter(branch => validateJsonSchema(branch, value, path).length === 0).length;
    if (matches !== 1) errors.push(`${path} must match exactly one allowed shape`);
    return errors;
  }
  if (schema.type !== undefined && !matchesType(schema.type, value)) {
    errors.push(`${path} must be ${schema.type}`);
    return errors;
  }
  if (Object.hasOwn(schema, 'const') && value !== schema.const) {
    errors.push(`${path} must equal ${JSON.stringify(schema.const)}`);
  }
  if (Array.isArray(schema.enum) && !schema.enum.includes(value)) {
    errors.push(`${path} must be one of ${schema.enum.map(item => JSON.stringify(item)).join(', ')}`);
  }
  if (isRecord(value)) {
    const properties = isRecord(schema.properties) ? schema.properties : {};
    for (const required of Array.isArray(schema.required) ? schema.required : []) {
      if (!Object.hasOwn(value, required)) errors.push(`${path}.${required} is required`);
    }
    for (const [key, item] of Object.entries(value)) {
      if (Object.hasOwn(properties, key)) {
        errors.push(...validateJsonSchema(properties[key], item, `${path}.${key}`));
      } else if (schema.additionalProperties === false) {
        errors.push(`${path}.${key} is not allowed`);
      }
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    value.forEach((item, index) => {
      errors.push(...validateJsonSchema(schema.items, item, `${path}[${index}]`));
    });
  }
  return errors;
}
