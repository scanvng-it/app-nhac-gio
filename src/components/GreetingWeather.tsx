import React, { useEffect, useState } from 'react';

type Weather = { temperature: number; code: number; place: string };
const DANANG = { latitude: 16.0544, longitude: 108.2022, place: 'Đà Nẵng' };

function greeting() {
  const hour = new Date().getHours();
  if (hour < 11) return 'Chào buổi sáng!';
  if (hour < 14) return 'Chào buổi trưa!';
  if (hour < 18) return 'Chào buổi chiều!';
  return 'Chào buổi tối!';
}
function condition(code: number): { icon: string; text: string } {
  if (code === 0) return { icon: '☀️', text: 'Trời quang' };
  if ([1, 2].includes(code)) return { icon: '🌤️', text: 'Ít mây' };
  if (code === 3) return { icon: '☁️', text: 'Nhiều mây' };
  if ([45, 48].includes(code)) return { icon: '🌫️', text: 'Có sương mù' };
  if ([51, 53, 55, 56, 57].includes(code)) return { icon: '🌦️', text: 'Mưa phùn' };
  if ([61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { icon: '🌧️', text: 'Có mưa' };
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { icon: '🌨️', text: 'Có tuyết' };
  if ([95, 96, 99].includes(code)) return { icon: '⛈️', text: 'Dông' };
  return { icon: '🌡️', text: 'Thời tiết hiện tại' };
}

export function GreetingWeather({ editorName }: { editorName: string }) {
  const [hello, setHello] = useState(greeting);
  const [weather, setWeather] = useState<Weather | null>(null);
  useEffect(() => {
    const timer = window.setInterval(() => setHello(greeting()), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    let active = true;
    const load = async (latitude: number, longitude: number, place: string) => {
      try {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=temperature_2m,weather_code&timezone=auto`;
        const response = await fetch(url);
        if (!response.ok) throw new Error('weather unavailable');
        const data = await response.json();
        if (active && data.current) setWeather({ temperature: Math.round(data.current.temperature_2m), code: data.current.weather_code, place });
      } catch {
        if (active && place !== DANANG.place) await load(DANANG.latitude, DANANG.longitude, DANANG.place);
      }
    };
    const fallback = () => void load(DANANG.latitude, DANANG.longitude, DANANG.place);
    if (!navigator.geolocation) fallback();
    else navigator.geolocation.getCurrentPosition(
      position => void load(position.coords.latitude, position.coords.longitude, 'Vị trí của bạn'),
      fallback,
      { enableHighAccuracy: false, timeout: 7000, maximumAge: 30 * 60 * 1000 },
    );
    return () => { active = false; };
  }, []);
  const wx = weather ? condition(weather.code) : null;
  return <div className="w-full min-w-0 sm:max-w-[210px] text-[10px] sm:text-[11px] leading-tight text-amber-100">
    <div className="font-extrabold truncate">{hello} {editorName.trim() || 'Gia đình'}</div>
    <div className="mt-0.5 flex items-center gap-1 text-amber-200/90">
      <span>{wx?.icon ?? '🌤️'}</span>
      <span className="truncate">{weather ? `${wx?.text} • ${weather.temperature}°C • ${weather.place}` : 'Đang cập nhật thời tiết…'}</span>
    </div>
  </div>;
}
