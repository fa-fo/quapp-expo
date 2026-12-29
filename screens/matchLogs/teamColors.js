// Feste Farbpalette für Trikotfarben (ohne zusätzliche Pakete), Reihenfolge = Reihenfolge im Auswahldialog.
// Schlüssel = Farbname (HTML-Name, wird gespeichert und vom Server gelesen), Wert = Hex-Code nur für die Anzeige.
// Weitere Farben: einfach hier ergänzen.
export const TEAM_COLORS = {
    red: '#FF0000',
    darkred: '#8B0000',
    orange: '#FF8C00',
    yellow: '#FFFF00',
    lime: '#00FF00',
    green: '#008000',
    darkgreen: '#006400',
    turquoise: '#00ACC1',
    skyblue: '#87CEEB',
    blue: '#0000FF',
    royalblue: '#4169E1',
    navy: '#000080',
    purple: '#800080',
    violet: '#8A2BE2',
    magenta: '#FF00FF',
    pink: '#FFC0CB',
    brown: '#A52A2A',
    black: '#000000',
    gray: '#808080',
    white: '#FFFFFF',
};

const HEX_PATTERN = /^#([0-9a-f]{3}|[0-9a-f]{6})$/;

// Anzeigefarbe '#RRGGBB' zu einem gespeicherten Farbwert: Farbname aus TEAM_COLORS ('Red', ' navy ')
// oder (ältere Daten) ein Hex-Code '#RGB' / '#RRGGBB'. Alles andere ergibt null.
export function getColorHex(value) {
    if (typeof value !== 'string') return null;
    const text = value.trim().toLowerCase();
    if (Object.prototype.hasOwnProperty.call(TEAM_COLORS, text)) return TEAM_COLORS[text];

    const hex = HEX_PATTERN.exec(text);
    if (!hex) return null;
    const digits = hex[1].length === 3 ? hex[1].split('').map((c) => c + c).join('') : hex[1];
    return '#' + digits.toUpperCase();
}

// Gleiche Farbe? Farbname und Hex-Code werden verglichen, egal wie sie geschrieben sind ('red' = '#FF0000').
export function isSameColor(a, b) {
    const first = getColorHex(a);
    return !!first && first === getColorHex(b);
}

// Gut lesbare Schriftfarbe (Haken) auf einem Farbfeld
export function getContrastColor(color) {
    const hex = getColorHex(color);
    if (!hex) return '#000000';
    const value = parseInt(hex.slice(1), 16);
    const r = (value >> 16) & 255;
    const g = (value >> 8) & 255;
    const b = value & 255;
    return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#000000' : '#FFFFFF';
}
