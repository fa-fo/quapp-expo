import {useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, View} from 'react-native';
import {useIsFocused, useRoute} from '@react-navigation/native';
import {activateKeepAwakeAsync, deactivateKeepAwake} from 'expo-keep-awake';
import TextC from '../../components/customText';
import MatchLogsAddEventModal from './modals/MatchLogsAddEventModal';
import MatchLogsCancelEventModal from './modals/MatchLogsCancelEventModal';
import MatchLogsPhotoModal from './modals/MatchLogsPhotoModal';
import FouledOutModal from '../../components/modals/FouledOutModal';
import DoubleYellowModal from '../../components/modals/DoubleYellowModal';
import {style} from '../../assets/styles.js';
import useMatchLogs from './useMatchLogs';
import ScoreBoard from './ScoreBoard';
import QueueBanner from './QueueBanner';
import TeamColorModal from './modals/TeamColorModal';
import {getColorHex} from './teamColors';
import EventList from './EventList';
import {CODE, isCancelButton, parseScore, showButtonArrow} from './matchLogsHelpers';

const KEEP_AWAKE_TAG = 'match-logs';
const LOGOUT_TIMEOUT_MS = 3000; // so lange wird max. auf das LOGOUT gewartet

export default function MatchLogsScreen({navigation}) {
    const s = style();
    const isFocused = useIsFocused();
    const {item: match} = useRoute().params;
    const scrollRef = useRef();
    const isLeavingRef = useRef(false); // Verlassen läuft (LOGOUT wird gesendet)
    const leaveAllowedRef = useRef(false); // Verlassen ist freigegeben, die Navigation darf durch
    const autoLogoutRef = useRef(false); // der Server hat abgemeldet: ohne Rückfrage verlassen

    const {
        isLoading,
        events,
        eventsFailed,
        liveLogsCalc,
        logs,
        isSendingEvent,
        storedScore,
        receivedAtRef,
        errorMessage,
        dismissError,
        sendEvent,
        submitEvent,
        cancelEvent,
        undoLastEvent,
        canUndo,
        queueItems,
        queueReady,
        teamColors,
        saveRemarksDraft,
        saveTeamColor,
        retryQueued,
        discardQueued,
        uploadPhoto,
    } = useMatchLogs(match);

    const pendingRef = useRef(0); // Anzahl noch nicht gesendeter Ereignisse, für den beforeRemove-Listener
    pendingRef.current = queueItems.filter((item) => !item.conditional).length;

    const remarksRef = useRef(match.remarks ?? ''); // Kommentar des Schiedsrichters, bewusst kein State
    const [remarksKey, setRemarksKey] = useState(0); // neuer Wert = Kommentarfeld wird mit remarksRef neu gefüllt
    const concludedRef = useRef(false); // Spiel abgeschlossen? Für den beforeRemove-Listener
    concludedRef.current = !!logs?.isMatchConcluded;
    const [teamsSwapped, setTeamsSwapped] = useState(false);
    const [colorPickerSlot, setColorPickerSlot] = useState(null); // 'teams1' | 'teams2' | null

    const [addEvent, setAddEvent] = useState(null);
    const [addEventModalVisible, setAddEventModalVisible] = useState(false);
    const [cancelEventModalVisible, setCancelEventModalVisible] = useState(false);
    const [photoModalVisible, setPhotoModalVisible] = useState(false);
    const [fouledOutModalVisible, setFouledOutModalVisible] = useState(false);
    const [doubleYellowModalVisible, setDoubleYellowModalVisible] = useState(false);

    // Abgeleitete Werte statt gespiegeltem State
    // Trikotfarbe: beim Start aus match.teams1.color / teams2.color gelesen, danach die Auswahl (siehe useMatchLogs)
    const colorOf = (slot) => getColorHex(teamColors[slot]); // gespeicherter Farbname -> Anzeigefarbe
    const team1 = {id: match.team1_id, name: match.teams1.name, slot: 'teams1', color: colorOf('teams1')};
    const team2 = {id: match.team2_id, name: match.teams2.name, slot: 'teams2', color: colorOf('teams2')};
    const [teamA, teamB] = teamsSwapped ? [team2, team1] : [team1, team2]; // A = links, B = rechts
    const scoreA = parseScore(storedScore, teamA.id);
    const scoreB = parseScore(storedScore, teamB.id);

    // Bildschirm anlassen (nicht im Web)
    useEffect(() => {
        if (Platform.OS === 'web') return;
        activateKeepAwakeAsync(KEEP_AWAKE_TAG).catch(() => {});
        return () => {
            deactivateKeepAwake(KEEP_AWAKE_TAG);
        };
    }, []);

    // Auto-Logout: Der LOGOUT wird über den beforeRemove-Listener gesendet.
    useEffect(() => {
        if (autoLogoutRef.current) return; // nur einmal, auch wenn mehrere Antworten mit isLoggedIn 0 eintreffen
        if (isFocused && liveLogsCalc && liveLogsCalc.isLoggedIn !== 1 && !liveLogsCalc.isMatchConcluded) {
            autoLogoutRef.current = true;
            navigation.goBack();
        }
    }, [isFocused, liveLogsCalc, navigation]);

    // Beim Verlassen des Screens LOGOUT senden, dann erst die Navigation fortsetzen.
    useEffect(() => {
        return navigation.addListener('beforeRemove', (e) => {
            if (!isFocused || leaveAllowedRef.current) return; // freigegeben: durchlassen
            e.preventDefault();
            if (isLeavingRef.current) return; // Verlassen läuft schon: weitere goBack()-Aufrufe ignorieren

            const leave = async () => {
                isLeavingRef.current = true;
                try {
                    // Kommentar sichern, solange das Spiel noch nicht abgeschlossen ist
                    if (!concludedRef.current) await saveRemarksDraft(remarksRef.current);
                    await Promise.race([
                        sendEvent({code: CODE.LOGOUT}),
                        new Promise((resolve) => setTimeout(resolve, LOGOUT_TIMEOUT_MS)),
                    ]);
                } finally {
                    leaveAllowedRef.current = true;
                    navigation.dispatch(e.data.action);
                }
            };

            // Bei Auto-Logout bleibt nichts anderes übrig als zu gehen; ungesendete Ereignisse bleiben gespeichert
            const pending = autoLogoutRef.current ? 0 : pendingRef.current;
            if (pending > 0) {
                Alert.alert(
                    'Noch nicht übertragen',
                    `${pending === 1 ? '1 Ereignis wurde' : pending + ' Ereignisse wurden'} noch nicht an den Server gesendet. ` +
                    'Sie bleiben gespeichert und werden gesendet, sobald dieses Spiel wieder geöffnet ist.',
                    [
                        {text: 'Hier bleiben', style: 'cancel'},
                        {text: 'Trotzdem verlassen', style: 'destructive', onPress: leave},
                    ]
                );
            } else {
                leave();
            }
        });
    }, [navigation, isFocused, sendEvent, saveRemarksDraft]);

    // Gesicherter Kommentar, der noch nicht gesendet wurde (z.B. nach Auto-Logout): ist neuer als match.remarks
    useEffect(() => {
        if (!queueReady) return;
        const pending = queueItems.filter((item) => item.op === 'remarks').pop();
        if (pending && remarksRef.current === (match.remarks ?? '')) {
            remarksRef.current = pending.remarks;
            setRemarksKey((key) => key + 1);
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [queueReady]);

    // Foul-Modals: nur reagieren, wenn neue Daten vom Server kommen (kein Mutieren des States)
    useEffect(() => {
        if (liveLogsCalc?.showFoulOutModal) {
            setFouledOutModalVisible(true);
        } else if (liveLogsCalc?.showDoubleYellowModal) {
            setDoubleYellowModalVisible(true);
        }
    }, [liveLogsCalc]);

    // Zum Button mit Pfeil scrollen
    useEffect(() => {
        if (logs && showButtonArrow(logs)) {
            scrollRef.current?.scrollToEnd();
        }
    }, [logs]);

    if (!liveLogsCalc) return null;

    const handleEventPress = (eventItem, teamId) => {
        const {code} = eventItem;

        if (!eventItem.logsAddableWithoutModal) {
            setAddEvent(eventItem);
            setAddEventModalVisible(true);
        } else if (code === CODE.LOGOUT) {
            navigation.goBack(); // sendet das LOGOUT über den beforeRemove-Listener
        } else if (code === CODE.PHOTO_ADD) {
            setPhotoModalVisible(true);
        } else if (isCancelButton(code, logs)) {
            cancelEvent(eventItem);
        } else {
            sendEvent(eventItem, teamId);
        }
    };

    // Fotos erst, wenn alles übertragen ist (der Server würde sie sonst evtl. ablehnen)
    const maxPhotos = queueItems.length > 0 ? 0 : global.settings.maxPhotos;

    // "Letzte Eingabe rückgängig": mit wartenden Ereignissen immer (lokaler Stand ist dann bewusst vor dem
    // Server), sonst nur, solange lokaler Stand und Serverstand zusammenpassen
    const scoreInSync = isSendingEvent || (
        parseScore(storedScore, match.team1_id) <= parseScore(liveLogsCalc.score, match.team1_id)
        && parseScore(storedScore, match.team2_id) <= parseScore(liveLogsCalc.score, match.team2_id)
    );
    const showUndo = !!(
        canUndo
        && logs.isMatchLive
        && (queueItems.some((item) => item.op !== 'color')
            || (liveLogsCalc.inserted_id && liveLogsCalc.score !== undefined && scoreInSync))
    );

    return (
        <KeyboardAvoidingView
            behavior="padding"
            style={{flex: 1}}
            enabled
            keyboardVerticalOffset={Platform.select({ios: 120, android: 160})}
        >
            <ScrollView ref={scrollRef} contentContainerStyle={s.matchDetailsView}>
                {errorMessage ? (
                    <Pressable onPress={dismissError}>
                        <TextC style={[s.centeredText100, s.textRed]}>{errorMessage}</TextC>
                    </Pressable>
                ) : null}

                <QueueBanner items={queueItems.filter((item) => !item.conditional)} onRetry={retryQueued} onDiscard={discardQueued}/>

                <ScoreBoard
                    teamA={teamA}
                    teamB={teamB}
                    scoreA={scoreA}
                    scoreB={scoreB}
                    isMatchEnded={!!logs.isMatchEnded}
                    isTime2swapSides={!!logs.isTime2swapSides}
                    showColors
                    colorsLocked={!!logs.isMatchConcluded}
                    onPickColor={setColorPickerSlot}
                    isSendingEvent={isSendingEvent}
                    showUndo={showUndo}
                    onSwap={() => setTeamsSwapped((v) => !v)}
                    onUndo={() => setCancelEventModalVisible(true)}
                />

                <TextC> </TextC>
                <View style={s.matchflexEventsView}>
                    {!logs.isMatchStarted ? (
                        <TextC style={[s.centeredText100, s.big3]}>{'Herzlich Willkommen zum heutigen Spiel!\n  '}</TextC>
                    ) : null}
                    {logs.isMatchConcluded ? (
                        <TextC style={[s.centeredText100, s.big3]}>
                            Das Spiel ist abgeschlossen, vielen Dank!{'\n'}
                        </TextC>
                    ) : null}
                    {logs.isMatchConcluded && logs.photos?.length > 0 ? (
                        <TextC style={[s.centeredText100, s.big22]}>
                            <TextC style={s.textGreen}> {'\u2714'}</TextC>
                            {logs.photos.length} Foto{logs.photos.length > 1 ? 's' : ''} hochgeladen
                        </TextC>
                    ) : null}

                    {isLoading ? (
                        <ActivityIndicator size="large" color="#00ff00" style={s.actInd}/>
                    ) : eventsFailed ? (
                        <TextC>Fehler!</TextC>
                    ) : (
                        <EventList
                            events={events}
                            match={match}
                            logs={logs}
                            teamA={teamA}
                            teamB={teamB}
                            receivedAtRef={receivedAtRef}
                            maxPhotos={maxPhotos}
                            isSendingEvent={isSendingEvent}
                            remarksRef={remarksRef}
                            remarksKey={remarksKey}
                            teamColors={{teams1: team1.color, teams2: team2.color}}
                            onPickColor={setColorPickerSlot}
                            onEventPress={handleEventPress}
                        />
                    )}

                    {!logs.isMatchReadyToStart && !logs.isMatchStarted ? (
                        <TextC style={s.centeredText100}>
                            Alle 3 Buttons müssen <TextC style={s.textGreen}>grün</TextC> sein, damit es losgehen kann!
                        </TextC>
                    ) : null}
                </View>
                <TextC> </TextC>

                <MatchLogsAddEventModal
                    match={match}
                    addEvent={addEvent}
                    visible={addEventModalVisible}
                    onClose={() => setAddEventModalVisible(false)}
                    onSubmit={(details) => submitEvent(addEvent, {...details, remarks: remarksRef.current})}
                />
                <MatchLogsCancelEventModal
                    visible={cancelEventModalVisible}
                    onClose={() => setCancelEventModalVisible(false)}
                    onConfirm={undoLastEvent}
                />
                <TeamColorModal
                    visible={colorPickerSlot !== null}
                    teamName={colorPickerSlot ? match[colorPickerSlot].name : ''}
                    currentColor={colorPickerSlot ? teamColors[colorPickerSlot] : null}
                    onSelect={(color) => {
                        saveTeamColor(colorPickerSlot, color);
                        setColorPickerSlot(null);
                    }}
                    onClose={() => setColorPickerSlot(null)}
                />
                <FouledOutModal
                    setModalVisible={setFouledOutModalVisible}
                    modalVisible={fouledOutModalVisible}
                />
                <DoubleYellowModal
                    setModalVisible={setDoubleYellowModalVisible}
                    modalVisible={doubleYellowModalVisible}
                />
                {Platform.OS !== 'web' ? (
                    <MatchLogsPhotoModal
                        visible={photoModalVisible}
                        onClose={() => setPhotoModalVisible(false)}
                        onUpload={uploadPhoto}
                    />
                ) : null}
            </ScrollView>
        </KeyboardAvoidingView>
    );
}
