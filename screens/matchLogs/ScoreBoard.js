import {useState} from 'react';
import {ActivityIndicator, Pressable, Text, View} from 'react-native';
import Icon from '@react-native-vector-icons/material-design-icons';
import TextC from '../../components/customText';
import {style} from '../../assets/styles.js';
import {useBlinking} from './useBlinking';

// Seitenwechsel-Button. Er blinkt (wie die Pfeile der anderen Buttons), wenn es Zeit zum Seitenwechsel ist,
// und hört nach dem ersten Tippen auf. Der Takt gehört nur dieser kleinen Komponente: Nur sie rendert
// im Takt neu, nicht das ganze Scoreboard.
function SwapSidesButton({isTime2swapSides, onPress}) {
    const s = style();
    const [tapped, setTapped] = useState(false);
    const showBlinking = useBlinking(isTime2swapSides && !tapped);

    const handlePress = () => {
        if (isTime2swapSides) setTapped(true); // nur ein Tippen zur richtigen Zeit beendet das Blinken
        onPress();
    };

    return (
        <Pressable style={[s.button1, s.viewStatus, s.buttonGreen]} onPress={handlePress}>
            <TextC style={[s.centeredText100, s.textButton1]} adjustsFontSizeToFit>
                <Icon name="swap-horizontal-bold" size={20} color={showBlinking ? '#fff' : '#3d8d02'}/>
            </TextC>
        </Pressable>
    );
}

/**
 * Teamnamen, Swap-Button, Spielstand und "Letzte Eingabe rückgängig".
 * teamA steht links, teamB rechts.
 */
export default function ScoreBoard({
                                       teamA,
                                       teamB,
                                       scoreA,
                                       scoreB,
                                       isMatchEnded,
                                       isSendingEvent,
                                       isTime2swapSides = false,
                                       showUndo,
                                       onSwap,
                                       onUndo,
                                   }) {
    const s = style();

    return (
        <>
            <View style={s.matchflexRowView}>
                <View style={{flex: 5}}>
                    <TextC style={[s.centeredText100, s.big2a]} numberOfLines={2} adjustsFontSizeToFit>
                        {teamA.name}
                    </TextC>
                </View>
                <View style={{flex: 1}}>
                    <SwapSidesButton isTime2swapSides={isTime2swapSides} onPress={onSwap}/>
                    <TextC style={[s.centeredText100, s.big2a, s.small]}>vs</TextC>
                </View>
                <View style={{flex: 5}}>
                    <TextC style={[s.centeredText100, s.big2a]} numberOfLines={2} adjustsFontSizeToFit>
                        {teamB.name}
                    </TextC>
                </View>
            </View>

            <View style={s.matchflexEventsView}>
                <TextC> </TextC>
                <TextC style={s.centeredText100} adjustsFontSizeToFit>
                    {isMatchEnded ? 'Endstand' : 'Spielstand'}:
                </TextC>
                <View style={s.matchflexRowView}>
                    <View style={{flex: 5}}>
                        <TextC style={[s.centeredText100, s.big1, s.textRed]}>{scoreA}</TextC>
                    </View>
                    <View style={{flex: 1}}>
                        <TextC style={[s.centeredText100, s.big1, s.textRed]}>
                            {isSendingEvent ? <ActivityIndicator size="large" color="#00ff00"/> : ':'}
                        </TextC>
                    </View>
                    <View style={{flex: 5}}>
                        <TextC style={[s.centeredText100, s.big1, s.textRed]}>{scoreB}</TextC>
                    </View>
                </View>

                {showUndo ? (
                    <View style={s.matchPressableView}>
                        <Pressable
                            style={[s.button1, s.buttonConfirm, s.buttonGreyBright, {width: '50%'}]}
                            onPress={onUndo}
                        >
                            <Text numberOfLines={1} style={[s.centeredText100, s.small]}>
                                <Icon name="undo-variant" size={15}/> Letzte Eingabe rückgängig
                            </Text>
                        </Pressable>
                    </View>
                ) : null}
            </View>
        </>
    );
}
