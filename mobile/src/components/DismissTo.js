import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback } from 'react';

/** Như Redirect nhưng quay về màn hình đã có trong ngăn xếp. Redirect tới một tab sẽ chồng thêm một cụm tab nữa */
export function DismissTo({ href }) {
  const router = useRouter();
  useFocusEffect(
    useCallback(() => {
      router.dismissTo(href);
    }, [router, href])
  );
  return null;
}
