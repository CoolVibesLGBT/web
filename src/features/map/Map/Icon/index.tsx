import AvatarImage from '@/components/ui/AvatarImage'
import { FunctionComponent } from 'react';

interface IconProps {
  item?: { public_id?: string; avatar?: unknown } | null;
  width?: number;
  height?: number;
}

// MapIcon FunctionComponent olarak tanımlandı
export const MapIcon: FunctionComponent<IconProps> = ({ item = null, width: _width = 24, height: _height = 24 }) => {
  return (
    <div className="flex flex-col gap-2 items-center justify-center min-w-[60px] min-h-[60px] max-w-[60px] max-h-[60px]">
      <AvatarImage user={item} variant="icon"
        alt="Map Icon"
        className={"rounded-full object-cover w-[60px] h-[60px]"}
      />
    </div>
  );
};
