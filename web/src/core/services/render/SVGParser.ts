/**
 * Utility class for parsing raw SVG markup strings into browser DOM elements.
 */
export class SVGParser {
  /**
   * Parses an SVG XML markup string into an SVGElement.
   * 
   * @param svgContent Raw SVG XML markup.
   * @returns Parsed SVGElement node.
   */
  public static parse(svgContent: string): SVGElement {
    if (typeof window === 'undefined') {
      throw new Error('SVGParser requires a browser environment containing XML DOMParser APIs.');
    }
    
    const parser = new DOMParser();
    const doc = parser.parseFromString(svgContent, 'image/svg+xml');
    
    // Check for XML parsing errors
    const errorNode = doc.querySelector('parsererror');
    if (errorNode) {
      throw new Error(`SVG XML Parsing failed: ${errorNode.textContent}`);
    }

    const element = doc.documentElement;
    if (element.nodeName.toLowerCase() !== 'svg') {
      throw new Error(`Parsed root element is not an <svg> tag: ${element.nodeName}`);
    }

    return element as unknown as SVGElement;
  }
}
