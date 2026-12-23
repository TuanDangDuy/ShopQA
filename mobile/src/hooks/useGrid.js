import { useState } from 'react';
import { useWindowDimensions } from 'react-native';

export const GRID_GAP = 12;
const MIN_CARD_WIDTH = 220; // màn hình rộng mới thêm cột thứ ba

/** Số cột và bề rộng thẻ của lưới sản phẩm, ít nhất 2 cột. Trả các prop cho FlatList và cardWidth */
export function useGrid() {
  const { width } = useWindowDimensions();
  const [listWidth, setListWidth] = useState(width);
  const columns = Math.max(2, Math.floor((listWidth - GRID_GAP) / (MIN_CARD_WIDTH + GRID_GAP)));
  return {
    cardWidth: Math.floor((listWidth - GRID_GAP * (columns + 1)) / columns),
    columns,
    listProps: { numColumns: columns, onLayout: (e) => setListWidth(e.nativeEvent.layout.width), columnWrapperStyle: { gap: GRID_GAP } },
  };
}
