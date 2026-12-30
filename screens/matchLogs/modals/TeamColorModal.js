import {Modal, Pressable, View} from 'react-native';
import Icon from '@react-native-vector-icons/material-design-icons';
import TextC from '../../../components/customText';
import {style} from '../../../assets/styles.js';
import {TEAM_COLORS, getContrastColor, isSameColor} from '../teamColors';

/**
 * Auswahl der Trikotfarbe aus der festen Palette. Der Dialog speichert nichts selbst:
 * onSelect(farbname) übernimmt der Aufrufer, z.B. onSelect('royalblue'). currentColor ist der gespeicherte Farbwert.
 */
export default function TeamColorModal({visible, teamName, currentColor, onSelect, onClose}) {
    const s = style();

    return (
        <Modal animationType="slide" transparent={true} visible={visible} onRequestClose={onClose}>
            <View style={s.centeredView}>
                <View style={[s.modalView, {width: '85%'}]}>
                    <TextC numberOfLines={2} style={s.centeredText100}>{`Trikotfarbe\n${teamName}`}</TextC>

                    <View style={{flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', marginVertical: 12}}>
                        {Object.entries(TEAM_COLORS).map(([name, hex]) => {
                            const selected = isSameColor(name, currentColor);
                            return (
                                <Pressable
                                    key={name}
                                    accessibilityLabel={name}
                                    onPress={() => onSelect(name)}
                                    style={{
                                        width: 48,
                                        height: 48,
                                        borderRadius: 24,
                                        margin: 6,
                                        backgroundColor: hex,
                                        borderWidth: selected ? 4 : 2,
                                        borderColor: selected ? '#3d8d02' : '#888',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                    }}
                                >
                                    {selected ? <Icon name="check" size={28} color={getContrastColor(hex)}/> : null}
                                </Pressable>
                            );
                        })}
                    </View>

                    <Pressable style={[s.button1, s.buttonGrey, {width: 170}]} onPress={onClose}>
                        <TextC style={[s.centeredText100, s.textButton1]}>abbrechen</TextC>
                    </Pressable>
                </View>
            </View>
        </Modal>
    );
}
