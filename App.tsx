import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Platform,
  Pressable,
  SafeAreaView,
  StatusBar,
  StyleSheet,
  Text,
  View
} from 'react-native';
import * as Location from 'expo-location';

import { findNearbyDrinkPlaces } from './src/services/placeSearch';
import type { Coordinates, DrinkPlace } from './src/types';
import { calculateBearing, formatDistance, normalizeDegrees } from './src/utils/geo';

const FALLBACK_LOCATION: Coordinates = {
  latitude: 55.751244,
  longitude: 37.618423
};

const SEARCH_RADIUS_METERS = 4000;

type AppStatus = 'booting' | 'ready' | 'permissionDenied' | 'searching' | 'error';

export default function App() {
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [status, setStatus] = useState<AppStatus>('booting');
  const [statusText, setStatusText] = useState('Запуск');
  const [position, setPosition] = useState<Coordinates>(FALLBACK_LOCATION);
  const [heading, setHeading] = useState(0);
  const [places, setPlaces] = useState<DrinkPlace[]>([]);
  const [targetIndex, setTargetIndex] = useState(0);
  const [openNow, setOpenNow] = useState(true);
  const [demoMotion, setDemoMotion] = useState(false);

  const target = places[targetIndex] ?? null;
  const targetBearing = target ? calculateBearing(position, target) : 0;
  const pointerAngle = normalizeDegrees(targetBearing - heading);

  const sourceLabel = useMemo(() => {
    if (!target) {
      return 'поиск';
    }

    if (target.source === '2gis') {
      return '2ГИС';
    }

    if (target.source === 'proxy') {
      return 'API';
    }

    return 'демо';
  }, [target]);

  const refreshPlaces = useCallback(
    async (origin: Coordinates, onlyOpen: boolean) => {
      setStatus('searching');
      setStatusText('Ищу ближайшее место');

      try {
        const results = await findNearbyDrinkPlaces({
          origin,
          openNow: onlyOpen,
          radiusMeters: SEARCH_RADIUS_METERS
        });

        setPlaces(results);
        setTargetIndex(0);
        setStatus('ready');
        setStatusText(results[0]?.source === 'demo' ? 'Демо-режим' : 'Готово');
      } catch (error) {
        setStatus('error');
        setStatusText('Поиск недоступен');
        setPlaces([]);
        console.warn(error);
      }
    },
    []
  );

  useEffect(() => {
    if (!ageConfirmed) {
      return;
    }

    let locationSubscription: Location.LocationSubscription | null = null;
    let headingSubscription: Location.LocationSubscription | null = null;
    let isMounted = true;

    async function boot() {
      setStatus('booting');
      setStatusText('Запрашиваю геопозицию');

      const permission = await Location.requestForegroundPermissionsAsync();

      if (permission.status !== Location.PermissionStatus.GRANTED) {
        if (!isMounted) {
          return;
        }

        setStatus('permissionDenied');
        setStatusText('Геопозиция выключена');
        setDemoMotion(true);
        await refreshPlaces(FALLBACK_LOCATION, openNow);
        return;
      }

      const lastKnown = await Location.getLastKnownPositionAsync();
      const currentPosition =
        lastKnown ??
        (await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced
        }));

      if (!isMounted) {
        return;
      }

      const nextPosition = {
        latitude: currentPosition.coords.latitude,
        longitude: currentPosition.coords.longitude
      };

      setPosition(nextPosition);
      await refreshPlaces(nextPosition, openNow);

      locationSubscription = await Location.watchPositionAsync(
        {
          accuracy: Location.Accuracy.Balanced,
          distanceInterval: 12,
          timeInterval: 7000
        },
        (location) => {
          const next = {
            latitude: location.coords.latitude,
            longitude: location.coords.longitude
          };
          setPosition(next);
        }
      );

      headingSubscription = await Location.watchHeadingAsync((nextHeading) => {
        const value =
          nextHeading.trueHeading != null && nextHeading.trueHeading >= 0
            ? nextHeading.trueHeading
            : nextHeading.magHeading;

        if (Number.isFinite(value)) {
          setHeading(normalizeDegrees(value));
          setDemoMotion(false);
        }
      });
    }

    boot().catch((error) => {
      console.warn(error);
      setStatus('error');
      setStatusText('Не удалось запустить сенсоры');
      setDemoMotion(true);
      refreshPlaces(FALLBACK_LOCATION, openNow).catch(console.warn);
    });

    return () => {
      isMounted = false;
      locationSubscription?.remove();
      headingSubscription?.remove();
    };
  }, [ageConfirmed, openNow, refreshPlaces]);

  useEffect(() => {
    if (!demoMotion || !ageConfirmed) {
      return undefined;
    }

    const interval = setInterval(() => {
      setHeading((value) => normalizeDegrees(value + 2.5));
    }, 80);

    return () => clearInterval(interval);
  }, [ageConfirmed, demoMotion]);

  const handleRefresh = () => {
    refreshPlaces(position, openNow).catch(console.warn);
  };

  const handleNextTarget = () => {
    if (places.length <= 1) {
      return;
    }

    setTargetIndex((index) => (index + 1) % places.length);
  };

  const handleRoute = async () => {
    if (!target) {
      return;
    }

    const from = `${position.latitude},${position.longitude}`;
    const to = `${target.latitude},${target.longitude}`;
    const url = `https://yandex.ru/maps/?rtext=${from}~${to}&rtt=pd`;

    const canOpen = await Linking.canOpenURL(url);
    if (!canOpen) {
      Alert.alert('Маршрут', 'Не удалось открыть приложение карт.');
      return;
    }

    await Linking.openURL(url);
  };

  if (!ageConfirmed) {
    return <AgeGate onConfirm={() => setAgeConfirmed(true)} />;
  }

  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <View style={styles.screen}>
        <View style={styles.header}>
          <View>
            <Text style={styles.brand}>Bar Compass</Text>
            <Text style={styles.subtitle}>стрелка к ближайшему месту</Text>
          </View>
          <View style={styles.badge}>
            <Text style={styles.badgeText}>18+</Text>
          </View>
        </View>

        <View style={styles.statusRow}>
          <Pill label={sourceLabel} tone="gold" />
          <Pill label={statusText} />
          {target?.isOpen === true ? <Pill label="открыто" tone="green" /> : null}
        </View>

        <View style={styles.compassWrap}>
          <View style={styles.compass}>
            <Text style={[styles.cardinal, styles.north]}>N</Text>
            <Text style={[styles.cardinal, styles.east]}>E</Text>
            <Text style={[styles.cardinal, styles.south]}>S</Text>
            <Text style={[styles.cardinal, styles.west]}>W</Text>
            <View style={styles.tickTop} />
            <View style={styles.tickRight} />
            <View style={styles.tickBottom} />
            <View style={styles.tickLeft} />
            <View style={[styles.needleOrbit, { transform: [{ rotate: `${pointerAngle}deg` }] }]}>
              <View style={styles.needleHead} />
              <View style={styles.needleStem} />
            </View>
            <View style={styles.centerDot}>
              <Text style={styles.centerDotText}>{Math.round(pointerAngle)}°</Text>
            </View>
          </View>
        </View>

        <View style={styles.targetPanel}>
          {status === 'searching' && places.length === 0 ? (
            <View style={styles.loadingLine}>
              <ActivityIndicator color="#f6c766" />
              <Text style={styles.mutedText}>Сканирую район</Text>
            </View>
          ) : target ? (
            <>
              <View style={styles.targetTopLine}>
                <Text style={styles.targetName} numberOfLines={1}>
                  {target.name}
                </Text>
                <Text style={styles.distance}>{formatDistance(target.distanceMeters)}</Text>
              </View>
              <Text style={styles.address} numberOfLines={1}>
                {target.address ?? 'Адрес уточняется'}
              </Text>
              <View style={styles.metaRow}>
                <Text style={styles.metaText}>Азимут {Math.round(targetBearing)}°</Text>
                {target.rating ? <Text style={styles.metaText}>Рейтинг {target.rating.toFixed(1)}</Text> : null}
                <Text style={styles.metaText}>{targetIndex + 1}/{places.length}</Text>
              </View>
            </>
          ) : (
            <Text style={styles.mutedText}>Поблизости ничего не найдено</Text>
          )}
        </View>

        <View style={styles.controls}>
          <Pressable
            accessibilityRole="button"
            style={[styles.controlButton, openNow && styles.controlButtonActive]}
            onPress={() => setOpenNow((value) => !value)}
          >
            <Text style={[styles.controlText, openNow && styles.controlTextActive]}>Сейчас</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.controlButton} onPress={handleNextTarget}>
            <Text style={styles.controlText}>Следующее</Text>
          </Pressable>
          <Pressable accessibilityRole="button" style={styles.controlButton} onPress={handleRefresh}>
            <Text style={styles.controlText}>Обновить</Text>
          </Pressable>
        </View>

        <Pressable
          accessibilityRole="button"
          style={[styles.routeButton, !target && styles.routeButtonDisabled]}
          onPress={handleRoute}
          disabled={!target}
        >
          <Text style={styles.routeButtonText}>Построить пеший маршрут</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function AgeGate({ onConfirm }: { onConfirm: () => void }) {
  return (
    <SafeAreaView style={styles.safeArea}>
      <StatusBar barStyle="light-content" />
      <View style={[styles.screen, styles.ageScreen]}>
        <View style={styles.ageMark}>
          <Text style={styles.ageMarkText}>18+</Text>
        </View>
        <Text style={styles.ageTitle}>Bar Compass</Text>
        <Text style={styles.ageCopy}>Доступно только совершеннолетним пользователям.</Text>
        <Pressable accessibilityRole="button" style={styles.routeButton} onPress={onConfirm}>
          <Text style={styles.routeButtonText}>Мне уже есть 18</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function Pill({ label, tone = 'default' }: { label: string; tone?: 'default' | 'gold' | 'green' }) {
  return (
    <View style={[styles.pill, tone === 'gold' && styles.pillGold, tone === 'green' && styles.pillGreen]}>
      <Text style={[styles.pillText, tone === 'gold' && styles.pillGoldText, tone === 'green' && styles.pillGreenText]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#12100d'
  },
  screen: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 28 : 10,
    paddingBottom: 18,
    backgroundColor: '#12100d'
  },
  header: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between'
  },
  brand: {
    color: '#fff6df',
    fontSize: 30,
    fontWeight: '800'
  },
  subtitle: {
    color: '#9d9483',
    fontSize: 14,
    marginTop: 3
  },
  badge: {
    width: 46,
    height: 46,
    borderRadius: 23,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#f6c766',
    backgroundColor: '#2b2418'
  },
  badgeText: {
    color: '#f6c766',
    fontWeight: '800'
  },
  statusRow: {
    minHeight: 40,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap'
  },
  pill: {
    minHeight: 30,
    paddingHorizontal: 12,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#25211c'
  },
  pillGold: {
    backgroundColor: '#f6c766'
  },
  pillGreen: {
    backgroundColor: '#1d3b2a'
  },
  pillText: {
    color: '#d8cebc',
    fontSize: 13,
    fontWeight: '700'
  },
  pillGoldText: {
    color: '#241909'
  },
  pillGreenText: {
    color: '#9df2bc'
  },
  compassWrap: {
    flex: 1,
    minHeight: 320,
    alignItems: 'center',
    justifyContent: 'center'
  },
  compass: {
    width: 292,
    height: 292,
    borderRadius: 146,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#3a3125',
    backgroundColor: '#191612',
    shadowColor: '#f6c766',
    shadowOpacity: 0.22,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 12 },
    elevation: 8
  },
  cardinal: {
    position: 'absolute',
    color: '#7f7667',
    fontWeight: '800',
    fontSize: 14
  },
  north: {
    top: 18
  },
  east: {
    right: 22
  },
  south: {
    bottom: 18
  },
  west: {
    left: 22
  },
  tickTop: {
    position: 'absolute',
    top: 46,
    width: 2,
    height: 32,
    backgroundColor: '#6a5840'
  },
  tickRight: {
    position: 'absolute',
    right: 46,
    width: 32,
    height: 2,
    backgroundColor: '#6a5840'
  },
  tickBottom: {
    position: 'absolute',
    bottom: 46,
    width: 2,
    height: 32,
    backgroundColor: '#6a5840'
  },
  tickLeft: {
    position: 'absolute',
    left: 46,
    width: 32,
    height: 2,
    backgroundColor: '#6a5840'
  },
  needleOrbit: {
    position: 'absolute',
    width: 220,
    height: 220,
    alignItems: 'center'
  },
  needleHead: {
    width: 0,
    height: 0,
    borderLeftWidth: 17,
    borderRightWidth: 17,
    borderBottomWidth: 48,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent',
    borderBottomColor: '#f6c766'
  },
  needleStem: {
    width: 8,
    height: 85,
    borderRadius: 4,
    backgroundColor: '#f6c766',
    marginTop: -1
  },
  centerDot: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff6df',
    borderWidth: 8,
    borderColor: '#2a241b'
  },
  centerDotText: {
    color: '#1f1710',
    fontSize: 17,
    fontWeight: '900'
  },
  targetPanel: {
    minHeight: 114,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#30291f',
    justifyContent: 'center',
    paddingVertical: 16
  },
  loadingLine: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center'
  },
  targetTopLine: {
    minHeight: 36,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12
  },
  targetName: {
    flex: 1,
    color: '#fff6df',
    fontSize: 24,
    fontWeight: '900'
  },
  distance: {
    color: '#f6c766',
    fontSize: 23,
    fontWeight: '900'
  },
  address: {
    color: '#b9ae9b',
    fontSize: 15,
    marginTop: 4
  },
  metaRow: {
    minHeight: 30,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
    marginTop: 10
  },
  metaText: {
    color: '#7f7667',
    fontSize: 13,
    fontWeight: '700'
  },
  mutedText: {
    color: '#9d9483',
    fontSize: 15,
    fontWeight: '700'
  },
  controls: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  controlButton: {
    flex: 1,
    minHeight: 46,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#24201b',
    borderWidth: 1,
    borderColor: '#342d24'
  },
  controlButtonActive: {
    backgroundColor: '#fff6df',
    borderColor: '#fff6df'
  },
  controlText: {
    color: '#d7ccba',
    fontSize: 14,
    fontWeight: '800'
  },
  controlTextActive: {
    color: '#1e1710'
  },
  routeButton: {
    minHeight: 54,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f6c766'
  },
  routeButtonDisabled: {
    opacity: 0.45
  },
  routeButtonText: {
    color: '#21180f',
    fontSize: 16,
    fontWeight: '900'
  },
  ageScreen: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18
  },
  ageMark: {
    width: 88,
    height: 88,
    borderRadius: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#f6c766',
    backgroundColor: '#2b2418'
  },
  ageMarkText: {
    color: '#f6c766',
    fontSize: 24,
    fontWeight: '900'
  },
  ageTitle: {
    color: '#fff6df',
    fontSize: 36,
    fontWeight: '900'
  },
  ageCopy: {
    maxWidth: 280,
    color: '#b9ae9b',
    fontSize: 16,
    lineHeight: 23,
    textAlign: 'center'
  }
});
