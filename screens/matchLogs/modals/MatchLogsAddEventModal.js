import {useMemo, useState} from 'react';
import {Modal, Pressable, Text, TextInput, View} from 'react-native';
import Icon from '@react-native-vector-icons/material-design-icons';
import TextC from '../../../components/customText';
import {isNumber} from '../../../components/functions/CheckFunctions';
import {style} from '../../../assets/styles.js';
import {useBlinking} from '../useBlinking';

/**
 * Bestätigungs-Dialog für Ereignisse, die ein Team und/oder eine Spielernummer brauchen.
 * Der Dialog sendet nichts selbst: onSubmit({teamId, playerNumber}) übernimmt der Aufrufer.
 */
export default function MatchLogsAddEventModal({match, addEvent, visible, onClose, onSubmit}) {
    const s = style();
    const [playerNumber, setPlayerNumber] = useState('');
    const [showPlayerError, setShowPlayerError] = useState(false);

    const teams = useMemo(() => [
        {id: match.team1_id, name: match.teams1.name},
        {id: match.team2_id, name: match.teams2.name},
    ], [match]);

    // Der blinkende Pfeil existiert nur beim reinen "Bestätigen"-Button; der Takt läuft nur dann.
    const showBlinking = useBlinking(visible && !!addEvent && !addEvent.needsTeamAssoc);

    if (!addEvent) return null;

    const resetAndClose = () => {
        setPlayerNumber('');
        setShowPlayerError(false);
        onClose();
    };

    const handleSubmit = (team) => {
        const trimmed = playerNumber.trim();
        const submitNumber = trimmed !== '' && isNumber(trimmed) ? parseInt(trimmed, 10) : null;

        if (addEvent.needsPlayerAssoc && submitNumber === null) {
            setShowPlayerError(true);
            return;
        }

        onSubmit({
            teamId: addEvent.needsTeamAssoc ? team.id : null,
            playerNumber: addEvent.needsPlayerAssoc ? submitNumber : null,
        });
        resetAndClose();
    };

    // Ohne Team-Zuordnung gibt es nur einen Bestätigen-Button
    const buttonTeams = addEvent.needsTeamAssoc ? teams : teams.slice(0, 1);

    return (
        <Modal animationType="slide" transparent={true} visible={visible} onRequestClose={resetAndClose}>
            <View style={s.centeredView}>
                <View style={s.modalView}>
                    <TextC>{addEvent.textConfirmHeader ?? 'Event für Team'}</TextC>
                    <TextC> </TextC>

                    {addEvent.needsPlayerAssoc ? (
                        <View>
                            <TextInput
                                style={[s.textInput, s.textInputLarge]}
                                onChangeText={(text) => {
                                    setPlayerNumber(text);
                                    setShowPlayerError(text === '');
                                }}
                                placeholder="Hier Nr. zuerst eingeben"
                                keyboardType="numeric"
                                maxLength={3}
                                value={playerNumber}
                            />
                            {showPlayerError ? (
                                <TextC style={s.failureText}>Bitte Spieler*innen-Nummer eingeben</TextC>
                            ) : null}
                        </View>
                    ) : null}

                    <View>
                        {buttonTeams.map((team) => (
                            <View key={team.id}>
                                <Pressable
                                    style={[s.button1, s.buttonGreen, s.buttonEvent, s.buttonBig1]}
                                    onPress={() => handleSubmit(team)}
                                >
                                    <TextC
                                        numberOfLines={2}
                                        style={[s.centeredText100, s.textButton1, addEvent.needsTeamAssoc ? null : s.big3]}
                                    >
                                        {addEvent.needsTeamAssoc ? (
                                            team.name
                                        ) : (
                                            <Text>
                                                <Icon name="arrow-right" size={30}
                                                      style={{color: showBlinking ? '#fff' : '#3d8d02'}}/>
                                                {' '}Bestätigen
                                            </Text>
                                        )}
                                    </TextC>
                                </Pressable>
                            </View>
                        ))}
                    </View>

                    <TextC> </TextC>
                    <Pressable style={[s.button1, s.buttonGrey, {width: 200}]} onPress={resetAndClose}>
                        <TextC style={[s.centeredText100, s.textButton1]}>abbrechen</TextC>
                    </Pressable>
                </View>
            </View>
        </Modal>
    );
}
