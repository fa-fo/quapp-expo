import {Pressable, Text} from 'react-native';
import IconIon from '@react-native-vector-icons/ionicons';
import Icon from '@react-native-vector-icons/material-design-icons';
import TextC from '../../components/customText';
import * as FoulFunctions from '../../components/functions/FoulFunctions';
import {style} from '../../assets/styles.js';
import {useBlinking} from './useBlinking';
import {
    CODE,
    PREFIX,
    getButtonText,
    getResultBorderWidth,
    isButtonDisabled,
    isOnPlaceButton,
    isOnPlaceDone,
    isResultButton,
    isResultSelected,
    showButtonArrow,
} from './matchLogsHelpers';

const BLINKING_CODES = new Set([CODE.MATCH_START, CODE.MATCH_END, CODE.MATCH_CONCLUDE]);

const checkbox = (checked) => (
    <Icon name={checked ? 'checkbox-marked-outline' : 'checkbox-blank-outline'} color="#fff" size={28}/>
);

function getButtonIcon(code, logs, match, showBlinking) {
    if (isOnPlaceButton(code)) return checkbox(isOnPlaceDone(code, logs));
    if (isResultButton(code)) return checkbox(isResultSelected(code, logs));

    switch (code) {
        case CODE.GOAL_1POINT:
            switch (match.sport.code) {
                case 'BB':
                    return <IconIon name="basketball" size={15} color="#fff"/>;
                case 'FB':
                    return <IconIon name="football" size={15} color="#fff"/>;
                case 'HB':
                    return <IconIon name="football-outline" size={15} color="#fff"/>;
                case 'VB':
                    return <Icon name="volleyball" size={15} color="#fff"/>;
                default:
                    return null;
            }
        case CODE.GOAL_2POINT:
            return (
                <Text>
                    <IconIon name="basketball" size={15} color="#fff"/>
                    <IconIon name="basketball" size={15} color="#fff"/>
                </Text>
            );
        case CODE.GOAL_3POINT:
            return (
                <Text>
                    <IconIon name="basketball" size={15} color="#fff"/>
                    <IconIon name="basketball" size={15} color="#fff"/>
                    <IconIon name="basketball" size={15} color="#fff"/>
                </Text>
            );
        case 'FOUL_CARD_YELLOW':
        case 'FOUL_CARD_RED_FB':
        case 'FOUL_CARD_RED_HB':
        case 'FOUL_CARD_RED_VB':
            return <Icon name="cards" size={15} style={{color: FoulFunctions.getFoulColor(code)}}/>;
        case 'FOUL_SUSP_FB':
        case 'FOUL_SUSP_HB':
            return <Icon name="hand-peace" size={15} style={{color: FoulFunctions.getFoulColor(code)}}/>;
        case CODE.MATCH_START:
        case CODE.MATCH_CONCLUDE:
            return <Icon name="arrow-right" size={28} style={{color: showBlinking ? '#fff' : '#3d8d02'}}/>;
        case CODE.MATCH_END:
            return (
                <Icon name="arrow-right" size={28}
                      style={{color: logs.isTime2matchEnd && showBlinking ? '#fff' : '#3d8d02'}}/>
            );
        case CODE.PHOTO_ADD:
            return <IconIon name="add-circle-outline" color="#fff" size={28}/>;
        case CODE.LOGOUT:
            return <Icon name="logout" color="#fff" size={28}/>;
        default:
            return null;
    }
}

// Liefert Style für den Button (Pressable) und für den Text darin.
function getStyles(code, logs, match, s) {
    const text = s.textButton1;

    if (isOnPlaceButton(code) && !isOnPlaceDone(code, logs)) {
        return {button: s.buttonGreyDark, text};
    }
    if (isResultButton(code) && !isResultSelected(code, logs)) {
        return {button: [s.buttonGreyDark, {borderWidth: getResultBorderWidth(code, logs, match)}], text};
    }
    if (code.startsWith(PREFIX.FOUL)) {
        return {
            button: s.buttonGrey,
            text: [text, s.textButtonFoul, {textDecorationColor: FoulFunctions.getFoulColor(code)}],
        };
    }
    if (code === CODE.MATCH_START || code === CODE.MATCH_END || code === CODE.MATCH_CONCLUDE) {
        return {button: s.buttonGreen, text: [text, showButtonArrow(logs) ? s.big22 : null]};
    }
    if (code === CODE.LOGOUT) {
        return {button: s.buttonRed, text};
    }
    return {button: s.buttonGreen, text};
}

function getButtonSize(code, match, s) {
    const isBasketball = match.sport.name === 'Basketball';

    if (code === CODE.GOAL_1POINT) return isBasketball ? s.buttonBigBB1 : s.buttonBigBB3;
    if (code === CODE.GOAL_2POINT && isBasketball) return s.buttonBigBB2;
    if (code === CODE.GOAL_3POINT && isBasketball) return s.buttonBigBB3;
    if (
        code === CODE.MATCH_START
        || code === CODE.MATCH_END
        || code === CODE.MATCH_CONCLUDE
        || code === CODE.PHOTO_ADD
        || code === CODE.LOGOUT
    ) {
        return s.buttonBig1;
    }
    return null;
}

export default function EventButton({
                                        eventItem,
                                        teamId = null,
                                        teamName = null,
                                        match,
                                        logs,
                                        isSendingEvent,
                                        onPress,
                                    }) {
    const s = style();
    const {code, name} = eventItem;
    const showBlinking = useBlinking(BLINKING_CODES.has(code)); // nur diese Buttons rendern im Takt neu
    const {button, text} = getStyles(code, logs, match, s);

    return (
        <Pressable
            style={[s.button1, s.buttonEvent, {width: '80%'}, button, getButtonSize(code, match, s)]}
            onPress={() => onPress(eventItem, teamId)}
            disabled={isButtonDisabled(code, logs, isSendingEvent)}
        >
            <TextC
                style={text}
                adjustsFontSizeToFit={code === CODE.MATCH_START}
                numberOfLines={code.startsWith(PREFIX.FOUL) || code === CODE.MATCH_START ? 1 : 2}
            >
                {getButtonIcon(code, logs, match, showBlinking)}
                {getButtonText(code, name, match)}
                {teamName !== null ? '\n' : null}
                {teamName !== null ? <Text numberOfLines={1}>{teamName}</Text> : null}
            </TextC>
        </Pressable>
    );
}
