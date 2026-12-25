import {useEffect, useMemo, useRef, useState} from 'react';
import {ActivityIndicator, Image, Modal, Pressable, StyleSheet, useWindowDimensions, View} from 'react-native';
import Icon from '@react-native-vector-icons/material-design-icons';
import {CameraView, useCameraPermissions} from 'expo-camera';
import * as ScreenOrientation from 'expo-screen-orientation';
import TextC from '../../../components/customText';
import * as ColorFunctions from '../../../components/functions/ColorFunctions';
import {style} from '../../../assets/styles.js';

const fill = {flex: 1, width: '100%', height: '100%'};
const errorBox = {position: 'absolute', top: 8, left: 0, right: 0, alignItems: 'center'};

const MSG_SNAP_FAILED = 'Das Foto konnte nicht aufgenommen werden. Bitte erneut versuchen.';
const MSG_UPLOAD_FAILED = 'Das Foto konnte nicht hochgeladen werden. Bitte erneut versuchen.';

/**
 * Kamera-Dialog für Fotos nach dem Spiel (Querformat).
 * Der Dialog lädt nichts selbst hoch: onUpload(base64) liefert true bei Erfolg.
 */
export default function MatchLogsPhotoModal({visible, onClose, onUpload}) {
    const s = style();
    const cameraRef = useRef(null);
    const {height} = useWindowDimensions();
    const [permission, requestPermission] = useCameraPermissions();
    const [facing, setFacing] = useState('back');
    const [photo, setPhoto] = useState(null); // vorhanden = Vorschau wird angezeigt
    const [isBusy, setIsBusy] = useState(false);
    const [error, setError] = useState(null);

    // Kamerabild und Vorschau im 4:3-Querformat
    const stageStyle = useMemo(
        () => ({height, width: (height / 3) * 4, alignSelf: 'center'}),
        [height]
    );

    // Querformat sperren, solange der Dialog offen ist. Das Cleanup gibt auch beim Unmount wieder frei.
    useEffect(() => {
        if (!visible) return;
        ScreenOrientation.lockAsync(ScreenOrientation.OrientationLock.LANDSCAPE_RIGHT).catch(() => {});
        return () => {
            ScreenOrientation.unlockAsync().catch(() => {});
        };
    }, [visible]);

    const reset = () => {
        setPhoto(null);
        setIsBusy(false);
        setError(null);
    };

    const handleClose = () => {
        reset();
        onClose();
    };

    const onSnap = async () => {
        if (isBusy) return;
        setIsBusy(true);
        setError(null);
        try {
            const result = await cameraRef.current?.takePictureAsync({quality: 0.7, base64: true});
            if (result?.base64) {
                setPhoto(result);
            } else {
                setError(MSG_SNAP_FAILED);
            }
        } catch (e) {
            setError(MSG_SNAP_FAILED);
        } finally {
            setIsBusy(false);
        }
    };

    const onSend = async () => {
        if (isBusy || !photo?.base64) return;
        setIsBusy(true);
        setError(null);
        const success = await onUpload(photo.base64);
        if (success) {
            handleClose();
        } else {
            setError(MSG_UPLOAD_FAILED);
            setIsBusy(false);
        }
    };

    const busyOr = (icon) => (isBusy ? <ActivityIndicator size={55} color="white"/> : icon);

    let content;
    if (!permission) {
        // Berechtigungsstatus wird noch geladen
        content = <ActivityIndicator size="large" color="#00ff00" style={s.actInd}/>;
    } else if (!permission.granted) {
        content = (
            <View style={[s.modalView, StyleSheet.absoluteFill, s.centeredView]}>
                <TextC style={{textAlign: 'center', fontWeight: 'bold'}}>
                    Bitte die Fotos im Querformat aufnehmen.
                </TextC>
                <TextC style={{textAlign: 'center'}}>Wir brauchen deine Erlaubnis, um die Kamera zu nutzen:</TextC>
                <Pressable style={[s.button1, s.buttonBig1, s.buttonGreen]} onPress={requestPermission}>
                    <TextC style={[s.textButton1, s.teamInfos, {textAlign: 'center'}]}>Erlaubnis gewähren</TextC>
                </Pressable>
                <Pressable style={[s.button1, s.buttonGrey]} onPress={handleClose}>
                    <TextC style={s.textButton1}>abbrechen</TextC>
                </Pressable>
            </View>
        );
    } else if (!photo) {
        content = (
            <View style={fill}>
                <CameraView
                    style={stageStyle}
                    facing={facing}
                    ref={cameraRef}
                    isActive={true}
                    photo={true}
                    enableZoomGesture={true}
                    orientation="landscape-right"
                />
                <View style={s.topleftButtonContainer}>
                    <Pressable onPress={() => setFacing((f) => (f === 'back' ? 'front' : 'back'))}>
                        <Icon name="camera-flip" size={48} color="green"/>
                    </Pressable>
                </View>
                <View style={s.toprightButtonContainer}>
                    <Pressable onPress={handleClose}>
                        <Icon name="close" size={48} color={ColorFunctions.getColor('primary')}/>
                    </Pressable>
                </View>
                <View style={s.bottomButtonContainer}>
                    <TextC style={{textAlign: 'right', width: 100}}>Bitte Foto im Querformat aufnehmen:</TextC>
                    <Pressable style={[s.button1, s.buttonGreen]} onPress={onSnap} disabled={isBusy}>
                        {busyOr(<Icon name="camera" size={55} color="white"/>)}
                        <TextC style={[s.textButton1, {textAlign: 'center'}]}>Snap</TextC>
                    </Pressable>
                </View>
            </View>
        );
    } else {
        content = (
            <View style={fill}>
                {photo.uri ? <Image source={{uri: photo.uri}} style={stageStyle}/> : null}
                <View style={s.toprightButtonContainer}>
                    <Pressable
                        style={[s.button1, s.buttonEvent, s.buttonRed]}
                        onPress={() => {
                            setPhoto(null);
                            setError(null);
                        }}
                        disabled={isBusy}
                    >
                        <Icon name="delete-forever-outline" size={48} color="#fff"/>
                    </Pressable>
                </View>
                <View style={s.bottomButtonContainer}>
                    <Pressable style={[s.button1, s.buttonGreen]} onPress={onSend} disabled={isBusy}>
                        {busyOr(<Icon name="send-check" size={55} color="#fff"/>)}
                        <TextC style={s.textButton1}>Absenden</TextC>
                    </Pressable>
                </View>
            </View>
        );
    }

    return (
        <Modal
            animationType="slide"
            transparent={true}
            visible={visible}
            supportedOrientations={['portrait', 'landscape']}
            onRequestClose={handleClose}
        >
            <View style={{flex: 1, backgroundColor: ColorFunctions.getColor('primaryBg')}}>
                {content}
                {error ? (
                    <View style={errorBox} pointerEvents="none">
                        <TextC style={s.failureText}>{error}</TextC>
                    </View>
                ) : null}
            </View>
        </Modal>
    );
}
