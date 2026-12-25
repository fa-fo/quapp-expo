import {TextInput} from 'react-native';
import {style} from '../../assets/styles.js';

/**
 * Kommentarfeld des Schiedsrichters. Das Feld ist unkontrolliert: Der Text liegt im
 * übergebenen Ref, nicht im State. Dadurch rendert beim Tippen nichts neu, und der
 * Text bleibt erhalten, falls das Feld zwischenzeitlich aus- und wieder eingeblendet wird.
 */
export default function RemarksInput({valueRef}) {
    return (
        <TextInput
            style={style().textInput}
            multiline={true}
            numberOfLines={4}
            defaultValue={valueRef.current}
            onChangeText={(text) => {
                valueRef.current = text;
            }}
            placeholder="Hier eingeben"
        />
    );
}
