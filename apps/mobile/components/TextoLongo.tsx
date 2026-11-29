import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, Keyboard, Platform, type TextInputProps } from 'react-native';
import { useTranslation } from 'react-i18next';

// Campo de texto LONGO (multiline) com o botao "Valmis / Готово / Done" para fechar o teclado (dono 29/11, ponto 2:
// "um botao ou um jeito mais facil de fechar o teclado"). No campo de varias linhas o Enter so pula linha e o teclado
// nao tinha como fechar a nao ser arrastando a tela. Enquanto o campo esta em foco aparece uma pilula no canto de cima
// do campo (sem empurrar nada: fica por cima da borda). Na web o navegador ja tem o proprio "Concluido". Tocar fora do
// campo tambem fecha (as telas usam keyboardShouldPersistTaps="handled" nas rolagens).
const TextoLongo = forwardRef<TextInput, TextInputProps & { testIDFechar?: string }>(function TextoLongo({ onFocus, onBlur, testIDFechar, ...props }, ref) {
  const { t } = useTranslation();
  const [foco, setFoco] = useState(false);
  const interno = useRef<TextInput>(null);
  useImperativeHandle(ref, () => interno.current as TextInput);
  if (Platform.OS === 'web' || !props.multiline) return <TextInput ref={interno} onFocus={onFocus} onBlur={onBlur} {...props} />;
  const cresce = typeof props.className === 'string' && /(^|\s)flex-1(\s|$)/.test(props.className);
  return (
    <View style={cresce ? { flex: 1 } : undefined}>
      <TextInput ref={interno} {...props}
        onFocus={(e) => { setFoco(true); onFocus?.(e); }}
        onBlur={(e) => { setFoco(false); onBlur?.(e); }} />
      {foco ? (
        <Pressable onPress={() => { interno.current?.blur(); Keyboard.dismiss(); }} accessibilityRole="button" accessibilityLabel={t('fixApp.fecharTeclado')}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }} testID={testIDFechar || 'fechar-teclado'}
          style={{ position: 'absolute', top: -14, right: 8, zIndex: 20 }}
          className="rounded-full bg-primary-600 px-3 py-1 shadow active:opacity-80">
          <Text className="text-white text-xs font-semibold">{t('fixApp.valmis')}</Text>
        </Pressable>
      ) : null}
    </View>
  );
});

export default TextoLongo;
