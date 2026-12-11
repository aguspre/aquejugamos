import { router } from 'expo-router';
import { Tabs } from 'expo-router/tabs';
import { Pressable, Text } from 'react-native';
import { usePalette } from '@/lib/theme';

export default function TabsLayout() {
  const c = usePalette();
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: c.surface },
        headerTintColor: c.text,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border },
        tabBarActiveTintColor: c.brand,
        tabBarInactiveTintColor: c.muted,
        tabBarIconStyle: { display: 'none' },
        tabBarLabelStyle: { fontSize: 14, fontWeight: '600' },
        sceneStyle: { backgroundColor: c.background },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Juntadas',
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Nueva juntada"
              onPress={() => router.push('/nueva-juntada')}
              style={{ paddingHorizontal: 16, paddingVertical: 8 }}
            >
              <Text style={{ color: c.brand, fontWeight: '700', fontSize: 15 }}>+ Nueva</Text>
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen name="ludoteca" options={{ title: 'Ludoteca' }} />
      <Tabs.Screen
        name="historial"
        options={{
          title: 'Historial',
          headerRight: () => (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Registrar partida"
              onPress={() => router.push('/registrar-partida')}
              style={{ paddingHorizontal: 16, paddingVertical: 8 }}
            >
              <Text style={{ color: c.brand, fontWeight: '700', fontSize: 15 }}>+ Registrar</Text>
            </Pressable>
          ),
        }}
      />
      <Tabs.Screen name="cuenta" options={{ title: 'Cuenta' }} />
    </Tabs>
  );
}
