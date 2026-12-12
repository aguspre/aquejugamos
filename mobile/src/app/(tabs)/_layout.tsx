import { Tabs } from 'expo-router/tabs';
import { useCSSVariable } from 'uniwind';
import { AppHeader } from '@/components/layout/AppHeader';
import { BottomNav } from '@/components/layout/BottomNav';

export default function TabsLayout() {
  const canvas = useCSSVariable('--color-canvas');
  return (
    <Tabs
      tabBar={(props) => <BottomNav {...props} />}
      screenOptions={{
        header: () => <AppHeader />,
        sceneStyle: { backgroundColor: typeof canvas === 'string' ? canvas : undefined },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Juntadas' }} />
      <Tabs.Screen name="ludoteca" options={{ title: 'Ludoteca' }} />
      <Tabs.Screen name="historial" options={{ title: 'Historial' }} />
      <Tabs.Screen name="grupos" options={{ title: 'Grupos' }} />
    </Tabs>
  );
}
