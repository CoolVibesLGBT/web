import { useAtomValue } from 'jotai';
import type { NearbyPerson } from '@/features/discovery/nearbyData';
import { globalState } from '../../../state/nearby';
import { avatarURL } from '../../../helpers/helpers';
import { decodeGeoHash } from './lib/helper/geocoder';
import GameMap, { type GameMarkerContent } from './game/GameMap';

interface MapProps {
  onMarkerClick?: (item: NearbyPerson) => void;
  onMapMoveEnd?: (lat: number, lng: number) => void;
  locations: NearbyPerson[];
}

const getMarkerContent = (item: NearbyPerson): GameMarkerContent => ({
  imageUrl: avatarURL(item),
  label: item?.username,
  variant: 'pokestop',
});

const getMarkerId = (item: NearbyPerson): string => item.public_id;

const getMarkerCoords = decodeGeoHash;

const Map = ({ onMarkerClick, onMapMoveEnd, locations }: MapProps) => {
  const { currentUserMapPosition } = useAtomValue(globalState);

  return (
    <GameMap
      locations={locations}
      getMarkerId={getMarkerId}
      getMarkerCoords={getMarkerCoords}
      getMarkerContent={getMarkerContent}
      onMarkerClick={onMarkerClick}
      onMapMoveEnd={onMapMoveEnd}
      playerPosition={currentUserMapPosition}
    />
  );
};

export default Map;
