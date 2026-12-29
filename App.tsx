import React from 'react';
import { StatusBar } from 'expo-status-bar';
import { Text, View } from 'react-native';
import { NavigationContainer, DefaultTheme } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import ChatScreen from './src/screens/ChatScreen';
import MemoriesScreen from './src/screens/MemoriesScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import { TAB_BAR_BOTTOM, TAB_BAR_HEIGHT } from './src/constants/layout';

const Tab = createBottomTabNavigator();

const NavTheme = {
  ...DefaultTheme,
  colors: {
    ...DefaultTheme.colors,
    background: '#05070D',
    card: 'transparent',
    border: 'transparent',
    text: '#AACCFF',
    primary: '#00AAFF',
    notification: '#00AAFF',
  },
};

const TAB_ICONS: Record<string, { icon: string; label: string }> = {
  Chat:     { icon: '🎙️', label: 'Talk' },
  Memories: { icon: '📚', label: 'Memories' },
  Settings: { icon: '⚙️', label: 'Profile' },
};

export default function App() {
  return (
    <NavigationContainer theme={NavTheme}>
      <StatusBar style="light" />
      <Tab.Navigator
        screenOptions={({ route }) => ({
          headerShown: false,
          tabBarActiveTintColor: '#00AAFF',
          tabBarInactiveTintColor: 'rgba(80,110,160,0.60)',
          tabBarStyle: {
            position: 'absolute',
            bottom: TAB_BAR_BOTTOM,
            left: 28,
            right: 28,
            height: TAB_BAR_HEIGHT,
            borderRadius: 32,
            backgroundColor: 'rgba(6, 12, 28, 0.92)',
            borderWidth: 1,
            borderColor: 'rgba(0,120,255,0.18)',
            shadowColor: '#0044FF',
            shadowOffset: { width: 0, height: 6 },
            shadowOpacity: 0.35,
            shadowRadius: 20,
            elevation: 20,
            paddingBottom: 0,
            paddingTop: 0,
          },
          tabBarLabelStyle: {
            fontSize: 10,
            fontWeight: '700',
            letterSpacing: 0.5,
            marginBottom: 6,
          },
          tabBarIcon: ({ focused }) => {
            const { icon } = TAB_ICONS[route.name];
            return (
              <View style={{
                alignItems: 'center',
                justifyContent: 'center',
                marginTop: 8,
              }}>
                {focused && (
                  <View style={{
                    position: 'absolute',
                    top: -4, width: 36, height: 36,
                    borderRadius: 18,
                    backgroundColor: 'rgba(0,170,255,0.12)',
                  }} />
                )}
                <Text style={{ fontSize: focused ? 22 : 18 }}>{icon}</Text>
              </View>
            );
          },
        })}
      >
        <Tab.Screen name="Chat"     component={ChatScreen}     options={{ title: TAB_ICONS['Chat'].label }} />
        <Tab.Screen name="Memories" component={MemoriesScreen} options={{ title: TAB_ICONS['Memories'].label }} />
        <Tab.Screen name="Settings" component={SettingsScreen} options={{ title: TAB_ICONS['Settings'].label }} />
      </Tab.Navigator>
    </NavigationContainer>
  );
}
