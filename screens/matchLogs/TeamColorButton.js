import {Pressable, Text} from 'react-native';
import ClothesIcon from '../../assets/images/clothes.svg'; // react-native-svg (per react-native-svg-transformer als Komponente)

/**
 * Knopf, der nur die Trikot-Grafik enthält. Die gewählte Trikotfarbe ist die Vordergrundfarbe der Grafik.
 * Die SVG hat eine dünne graue Kontur, damit auch Weiß und Schwarz sichtbar bleiben.
 * Ohne gewählte Farbe: helle Grafik mit einem Fragezeichen in der Mitte.
 */
export default function TeamColorButton({color, onPress, disabled = false, size = 32, style}) {
    return (
        <Pressable
            onPress={onPress}
            disabled={disabled}
            hitSlop={8}
            accessibilityLabel="Trikotfarbe wählen"
            style={[{width: size, height: size, alignItems: 'center', justifyContent: 'center'}, style]}
        >
            {/* Die SVG zeichnet mit fill="currentColor": color bestimmt die Farbe */}
            <ClothesIcon width={size} height={size} color={color ?? '#DDDDDD'}/>
            {!color ? (
                <Text
                    pointerEvents="none"
                    style={{
                        position: 'absolute',
                        fontSize: size * 0.5,
                        lineHeight: size * 0.6,
                        fontWeight: 'bold',
                        color: '#555555',
                        includeFontPadding: false,
                    }}
                >
                    ?
                </Text>
            ) : null}
        </Pressable>
    );
}
