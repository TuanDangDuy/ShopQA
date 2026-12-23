// Chụp hoặc chọn ảnh, thu nhỏ trước khi gửi (REQ-MOB-61)
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';

const MAX_EDGE = 1600;

/** Lưu lại thành JPEG: dưới giới hạn 2 MB của máy chủ, nhận cả ảnh HEIC của iPhone và bỏ vị trí chụp trong EXIF */
async function shrink({ uri, width, height }) {
  const context = ImageManipulator.manipulate(uri);
  if (Math.max(width, height) > MAX_EDGE) context.resize(width >= height ? { width: MAX_EDGE } : { height: MAX_EDGE });
  const image = await context.renderAsync();
  return (await image.saveAsync({ compress: 0.7, format: SaveFormat.JPEG })).uri;
}

async function shrinkAll({ canceled, assets }, limit) {
  const uris = [];
  if (!canceled) for (const asset of assets.slice(0, limit)) uris.push(await shrink(asset)); // lần lượt để không tốn bộ nhớ
  return uris;
}

/** Trả danh sách uri (rỗng nếu người dùng bỏ qua), hoặc null khi không có quyền dùng máy ảnh */
export async function takePhoto() {
  const { granted } = await ImagePicker.requestCameraPermissionsAsync();
  return granted ? shrinkAll(await ImagePicker.launchCameraAsync({ mediaTypes: ['images'] }), 1) : null;
}

/** Bộ chọn ảnh của hệ điều hành chỉ đưa cho app ảnh được chọn nên không cần xin quyền. Vài máy Android không áp dụng selectionLimit */
export const choosePhotos = async (limit) =>
  shrinkAll(await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsMultipleSelection: true, selectionLimit: limit }), limit);
