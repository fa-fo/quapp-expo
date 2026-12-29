import {View} from 'react-native';
import TextC from '../../components/customText';
import {style} from '../../assets/styles.js';
import EventButton from './EventButton';
import FoulCards from './FoulCards';
import RemarksInput from './RemarksInput';
import TeamColorButton from './TeamColorButton';
import {
    CODE,
    PREFIX,
    TEAM_ON_PLACE_SLOT,
    isEventVisibleForSport,
    isEventVisibleInPhase,
} from './matchLogsHelpers';

/**
 * Zeigt alle Ereignis-Buttons, die in der aktuellen Spielphase und für die Sportart relevant sind.
 */
export default function EventList({
                                      events,
                                      match,
                                      logs,
                                      teamA,
                                      teamB,
                                      receivedAtRef,
                                      maxPhotos,
                                      isSendingEvent,
                                      remarksRef,
                                      remarksKey = 0,
                                      teamColors = {},
                                      onPickColor,
                                      onEventPress,
                                  }) {
    const s = style();

    const visibleEvents = events.filter(
        (e) => isEventVisibleInPhase(e.code, logs, maxPhotos) && isEventVisibleForSport(e.showOnSportsOnly, match.sport_id)
    );

    const renderButton = (eventItem, team = null) => (
        <EventButton
            eventItem={eventItem}
            teamId={team ? team.id : null}
            teamName={team ? team.name : null}
            match={match}
            logs={logs}
            isSendingEvent={isSendingEvent}
            onPress={onEventPress}
        />
    );

    return visibleEvents.map((eventItem) => {
        const {code} = eventItem;
        const showRemarks = code === CODE.RESULT_WIN_TEAM2
            && logs.isMatchEnded
            && !logs.isMatchConcluded
            && logs.teamWon !== undefined;

        return (
            <View key={eventItem.id} style={{width: '100%'}}>
                {eventItem.textHeaderBeforeButton !== null ? (
                    <TextC style={s.centeredText100}>{eventItem.textHeaderBeforeButton}</TextC>
                ) : null}

                {code.startsWith(PREFIX.GOAL) ? (
                    // Tore: je ein Button pro Team
                    <View style={s.matchflexRowView}>
                        <View style={[s.viewRight, {flex: 1}]}>{renderButton(eventItem, teamA)}</View>
                        <View style={[s.viewLeft, {flex: 1}]}>{renderButton(eventItem, teamB)}</View>
                    </View>
                ) : TEAM_ON_PLACE_SLOT[code] ? (
                    // "Anwesend" eines Teams: rechts daneben die Trikotfarbe
                    <View style={s.matchflexRowView}>
                        <View style={{flex: 1}}/>
                        <View style={[s.viewCentered, {flex: 2.3}]}>{renderButton(eventItem)}</View>
                        <View style={{flex: 1, justifyContent: 'center', alignItems: 'flex-start', paddingLeft: 4}}>
                            <TeamColorButton
                                color={teamColors[TEAM_ON_PLACE_SLOT[code]]}
                                onPress={() => onPickColor(TEAM_ON_PLACE_SLOT[code])}
                            />
                        </View>
                    </View>
                ) : (
                    <View style={s.matchflexRowView}>
                        <FoulCards logs={logs} code={code} teamId={teamA.id} receivedAtRef={receivedAtRef}/>
                        <View style={[s.viewCentered, {flex: 2.3}]}>{renderButton(eventItem)}</View>
                        <FoulCards logs={logs} code={code} teamId={teamB.id} receivedAtRef={receivedAtRef}/>
                    </View>
                )}

                {showRemarks ? (
                    <View>
                        <TextC style={s.centeredText100}>
                            Besondere Vorkommnisse bzw. Kommentar des Schiedsrichters:
                        </TextC>
                        <RemarksInput key={remarksKey} valueRef={remarksRef}/>
                    </View>
                ) : null}

                {code === CODE.MATCH_CONCLUDE ? (
                    <View>
                        <TextC style={s.centeredText100}>
                            Nach dem Abschließen könnt ihr noch Fotos hochladen.
                        </TextC>
                    </View>
                ) : null}
            </View>
        );
    });
}
