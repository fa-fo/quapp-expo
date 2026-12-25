import {Modal, Pressable, View} from 'react-native';
import Icon from '@react-native-vector-icons/material-design-icons';
import TextC from '../../../components/customText';
import {style} from '../../../assets/styles.js';

/**
 * Bestätigungs-Dialog für "Letzte Eingabe rückgängig".
 * Der Dialog sendet nichts selbst: onConfirm() übernimmt der Aufrufer.
 */
export default function MatchLogsCancelEventModal({visible, onClose, onConfirm}) {
    const s = style();

    const handleConfirm = () => {
        onConfirm();
        onClose();
    };

    return (
        <Modal animationType="slide" transparent={true} visible={visible} onRequestClose={onClose}>
            <View style={s.centeredView}>
                <View style={[s.modalView, {width: '80%'}]}>
                    <TextC numberOfLines={2} style={s.centeredText100}>
                        {'Bitte Rückgängigmachen\nbestätigen'}
                    </TextC>
                    <Pressable
                        style={[s.button1, s.buttonGreen, s.buttonEvent, s.buttonBig1, {width: '95%'}]}
                        onPress={handleConfirm}
                    >
                        <TextC style={[s.centeredText100, s.textButton1]}>
                            <Icon name="arrow-right" size={15} color="#fff"/>{' Bestätigen'}
                        </TextC>
                    </Pressable>
                    <TextC> </TextC>
                    <Pressable style={[s.button1, s.buttonGrey, {width: 170}]} onPress={onClose}>
                        <TextC style={[s.centeredText100, s.textButton1]}>abbrechen</TextC>
                    </Pressable>
                </View>
            </View>
        </Modal>
    );
}
