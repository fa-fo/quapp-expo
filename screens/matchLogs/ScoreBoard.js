import {ActivityIndicator, Pressable, Text, View} from 'react-native';
import Icon from '@react-native-vector-icons/material-design-icons';
import TextC from '../../components/customText';
import {style} from '../../assets/styles.js';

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
                    <Pressable style={[s.button1, s.viewStatus, s.buttonGreen]} onPress={onSwap}>
                        <TextC style={[s.centeredText100, s.textButton1]} adjustsFontSizeToFit>
                            <Icon name="swap-horizontal-bold" size={20} color="#fff"/>
                        </TextC>
                    </Pressable>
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
