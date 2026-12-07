import { requireJson } from '@shell/utils/require-asset';

/**
 * Brand/Theme metadata
 */
export interface BrandMeta {
  // Does the banner have a stylesheet?
  hasStylesheet?: string;
  banner?: {
    // Text alignment for the banner text overlayed on the banner image
    textAlign?: string;
  }
}

/**
 * Get the brand/theme meta information for the specified brand
 *
 * @param brand - The brand identifier
 * @returns Brand meta information or empty object if none available
 */
export function getBrandMeta(brand: string): BrandMeta {
  let brandMeta: BrandMeta = {};

  if (brand) {
    try {
      brandMeta = requireJson(`~shell/assets/brand/${ brand }/metadata.json`) as BrandMeta;
    } catch {}
  }

  return brandMeta;
}

/**
 * Contents of the `ui-brand` setting. Stored as a plain brand string, or as JSON when an extension theme is chosen
 */
export interface BrandSetting {
  /**
   * Built-in brand (e.g. `suse`), empty for none
   */
  brand: string;
  /**
   * Key of the extension theme the admin chose, empty for Default
   */
  extensionBrand: string;
}

/**
 * Parse the `ui-brand` setting value, which is either a plain brand or JSON `{ "brand": ..., "extensionBrand": ... }`
 *
 * @param value - The setting's value
 * @returns The brand and extension theme. Anything that isn't valid JSON starting with `{` is treated as a plain brand
 */
export function parseBrandSetting(value?: string): BrandSetting {
  if (value?.startsWith('{')) {
    try {
      const parsed = JSON.parse(value);

      return {
        brand:          typeof parsed.brand === 'string' ? parsed.brand : '',
        extensionBrand: typeof parsed.extensionBrand === 'string' ? parsed.extensionBrand : '',
      };
    } catch {}
  }

  return { brand: value || '', extensionBrand: '' };
}

/**
 * Create the `ui-brand` setting value. JSON only when an extension theme is chosen, so older UIs and other readers see
 * the plain brand otherwise
 *
 * @param setting - The brand and extension theme
 * @param defaultBrand - The setting's default. A brand matching it is stored as `''` so the setting keeps following its default
 * @returns The value to store
 */
export function stringifyBrandSetting({ brand, extensionBrand }: BrandSetting, defaultBrand?: string): string {
  if (extensionBrand) {
    return JSON.stringify({ brand, extensionBrand });
  }

  return brand === defaultBrand ? '' : brand;
}
