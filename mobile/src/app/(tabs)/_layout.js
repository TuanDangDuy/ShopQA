import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs } from 'expo-router';
import { useCart } from '../../context/CartContext';
import { useSideInsets } from '../../hooks/useSideInsets';
import { colors } from '../../theme';

const TABS = [
  { name: 'index', title: 'Trang chủ', icon: 'home', testID: 'tab-home' },
  { name: 'products', title: 'Sản phẩm', icon: 'grid', testID: 'tab-products' },
  { name: 'cart', title: 'Giỏ hàng', icon: 'cart', testID: 'tab-cart' },
  { name: 'orders', title: 'Đơn hàng', icon: 'receipt', testID: 'tab-orders' },
  { name: 'account', title: 'Tài khoản', icon: 'person', testID: 'tab-account' },
];

export default function TabsLayout() {
  const sceneStyle = useSideInsets();
  const cartCount = useCart().cart?.totalQuantity || undefined; // 0 thì không hiện số
  return (
    <Tabs screenOptions={{ tabBarActiveTintColor: colors.primary, tabBarInactiveTintColor: colors.muted, headerTintColor: colors.text, sceneStyle }}>
      {TABS.map(({ name, title, icon, testID }) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title,
            tabBarButtonTestID: testID,
            // Không đặt thì nhãn trên Android lẫn cả ký tự của icon
            tabBarAccessibilityLabel: name === 'cart' && cartCount ? `${title}, ${cartCount} sản phẩm` : title,
            tabBarBadge: name === 'cart' ? cartCount : undefined,
            tabBarIcon: ({ focused, color, size }) => <Ionicons name={focused ? icon : `${icon}-outline`} color={color} size={size} />,
          }}
        />
      ))}
    </Tabs>
  );
}
