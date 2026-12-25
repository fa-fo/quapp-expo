import {Pressable, View} from 'react-native';
import TextC from '../../components/customText';
import {style} from '../../assets/styles.js';

/**
 * Zeigt Tore und Fouls, die noch nicht übertragen wurden. Bei einem Ereignis, das der Server
 * abgelehnt hat, kann der Nutzer es erneut versuchen oder verwerfen.
 * Normales, schnelles Senden bleibt unsichtbar: Der Hinweis erscheint erst nach einem Fehlversuch.
 */
export default function QueueBanner({items, onRetry, onDiscard}) {
    const s = style();
    const needsAttention = items.some((item) => item.state === 'rejected' || item.attempts > 0);
    if (!needsAttention) return null;

    const rejected = items[0].state === 'rejected' ? items[0] : null;
    const others = items.length - (rejected ? 1 : 0);

    return (
        <View style={{width: '100%'}}>
            {rejected ? (
                <>
                    <TextC style={[s.centeredText100, s.textRed]}>
                        {`Vom Server abgelehnt: ${rejected.label}`}
                    </TextC>
                    <View style={{flexDirection: 'row', justifyContent: 'space-around'}}>
                        <Pressable style={[s.button1, s.buttonGreen, {width: 160}]}
                                   onPress={() => onRetry(rejected.id)}>
                            <TextC style={[s.centeredText100, s.textButton1]}>Erneut versuchen</TextC>
                        </Pressable>
                        <Pressable style={[s.button1, s.buttonGrey, {width: 120}]}
                                   onPress={() => onDiscard(rejected.id)}>
                            <TextC style={[s.centeredText100, s.textButton1]}>Verwerfen</TextC>
                        </Pressable>
                    </View>
                    {others > 0 ? (
                        <TextC style={s.centeredText100}>
                            {others === 1 ? '1 weiteres Ereignis wartet.' : `${others} weitere Ereignisse warten.`}
                        </TextC>
                    ) : null}
                </>
            ) : (
                <TextC style={[s.centeredText100, s.textRed]}>
                    {items.length === 1 ? '1 Ereignis wartet' : `${items.length} Ereignisse warten`}
                    {' auf Übertragung. Keine Verbindung, es wird weiter versucht.'}
                </TextC>
            )}
        </View>
    );
}
