import React, { useEffect, useMemo, useState } from "react";
import {
  Alert, FlatList, Keyboard, Platform, SafeAreaView, ScrollView,
  StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { StatusBar as ExpoStatusBar } from "expo-status-bar";
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent
} from "expo-speech-recognition";

const STORAGE_KEY = "masareef_beity_expenses_v1";
const CATEGORIES = ["أكل وشرب", "منظفات", "مواصلات", "فواتير", "صحة", "تعليم", "أخرى"];

function normalizeDigits(value = "") {
  const map = {"٠":"0","١":"1","٢":"2","٣":"3","٤":"4","٥":"5","٦":"6","٧":"7","٨":"8","٩":"9",
               "۰":"0","۱":"1","۲":"2","۳":"3","۴":"4","۵":"5","۶":"6","۷":"7","۸":"8","۹":"9"};
  return value.replace(/[٠-٩۰-۹]/g, d => map[d] || d);
}
function parseExpense(raw) {
  const text = normalizeDigits(raw).replace(/٫/g, ".").trim();
  const match = text.match(/(?:صرفت\s*)?(\d+(?:[.,]\d{1,2})?)/);
  if (!match) return null;
  const amount = Number(match[1].replace(",", "."));
  if (!Number.isFinite(amount) || amount <= 0) return null;
  let note = text.replace(match[0], "").replace(/^(جنيه|جنيهات|ج|ريال|درهم)\s*/i, "").trim();
  note = note.replace(/^(جبت|اشتريت|دفعت|على|في)\s*/, "").trim();
  return { amount, note: note || "مصروف" };
}
function monthKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,"0")}`;
}
function money(n) {
  return `${Number(n || 0).toLocaleString("ar-EG", {maximumFractionDigits:2})} ج.م`;
}
function dateLabel(iso) {
  return new Date(iso).toLocaleDateString("ar-EG", { day:"numeric", month:"short", hour:"2-digit", minute:"2-digit" });
}

export default function App() {
  const [expenses, setExpenses] = useState([]);
  const [input, setInput] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [listening, setListening] = useState(false);
  const [recognized, setRecognized] = useState("");
  const [monthOffset, setMonthOffset] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const saved = await AsyncStorage.getItem(STORAGE_KEY);
        if (saved) setExpenses(JSON.parse(saved));
      } catch (e) {
        Alert.alert("تنبيه", "لم نتمكن من قراءة المصروفات المحفوظة.");
      } finally { setLoaded(true); }
    })();
  }, []);

  useEffect(() => {
    if (loaded) AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(expenses)).catch(() => {});
  }, [expenses, loaded]);

  useSpeechRecognitionEvent("start", () => setListening(true));
  useSpeechRecognitionEvent("end", () => setListening(false));
  useSpeechRecognitionEvent("error", (event) => {
    setListening(false);
    Alert.alert("تعذر التسجيل", event?.message || "تأكد من السماح باستخدام الميكروفون وتوفر خدمة التعرف على الكلام.");
  });
  useSpeechRecognitionEvent("result", (event) => {
    const transcript = event.results?.[0]?.transcript || "";
    if (transcript) {
      setRecognized(transcript);
      setInput(transcript);
    }
  });

  const shownMonth = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + monthOffset);
    return d;
  }, [monthOffset]);
  const shownKey = monthKey(shownMonth);
  const monthExpenses = useMemo(
    () => expenses.filter(e => monthKey(e.createdAt) === shownKey),
    [expenses, shownKey]
  );
  const total = monthExpenses.reduce((sum, e) => sum + e.amount, 0);
  const todayKey = new Date().toDateString();
  const todayTotal = expenses.filter(e => new Date(e.createdAt).toDateString() === todayKey)
    .reduce((sum, e) => sum + e.amount, 0);

  function startVoice() {
    Keyboard.dismiss();
    setRecognized("");
    try {
      ExpoSpeechRecognitionModule.requestPermissionsAsync().then(result => {
        if (!result.granted) {
          Alert.alert("إذن الميكروفون", "اسمح للتطبيق باستخدام الميكروفون من إعدادات الهاتف.");
          return;
        }
        ExpoSpeechRecognitionModule.start({
          lang: "ar-EG",
          interimResults: false,
          continuous: false,
          maxAlternatives: 1
        });
      }).catch(() => Alert.alert("مشكلة", "تعذر طلب إذن الميكروفون."));
    } catch (e) {
      Alert.alert("مشكلة", "ميزة الصوت تحتاج إلى نسخة التطبيق المثبتة، ولا تعمل داخل معاينة Expo Go.");
    }
  }

  function saveExpense() {
    const parsed = parseExpense(input);
    if (!parsed) {
      Alert.alert("راجع المبلغ", "اكتب أو قل مثالًا: صرفت ٢٠ جنيه جبت جبنة");
      return;
    }
    const expense = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
      amount: parsed.amount,
      note: parsed.note,
      category: guessCategory(parsed.note),
      createdAt: new Date().toISOString()
    };
    setExpenses(prev => [expense, ...prev]);
    setInput("");
    setRecognized("");
    Keyboard.dismiss();
  }

  function removeExpense(id) {
    Alert.alert("حذف المصروف", "هل تريد حذف هذا المصروف؟", [
      { text: "إلغاء", style: "cancel" },
      { text: "حذف", style: "destructive", onPress: () => setExpenses(prev => prev.filter(e => e.id !== id)) }
    ]);
  }

  const monthName = shownMonth.toLocaleDateString("ar-EG", {month:"long", year:"numeric"});

  return (
    <SafeAreaView style={styles.safe}>
      <ExpoStatusBar style="dark" />
      <StatusBar barStyle="dark-content" backgroundColor="#F4F7F3" />
      <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>مصاريف بيتي</Text>
            <Text style={styles.subtitle}>كل مصروفات البيت في مكان واحد</Text>
          </View>
          <Text style={styles.logo}>🏡</Text>
        </View>

        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>إجمالي مصاريف {monthName}</Text>
          <Text style={styles.total}>{money(total)}</Text>
          <View style={styles.monthNav}>
            <TouchableOpacity onPress={() => setMonthOffset(v => v-1)} style={styles.navButton}><Text style={styles.navText}>الشهر السابق</Text></TouchableOpacity>
            <TouchableOpacity onPress={() => setMonthOffset(0)} style={styles.navButton}><Text style={styles.navText}>هذا الشهر</Text></TouchableOpacity>
            <TouchableOpacity disabled={monthOffset >= 0} onPress={() => setMonthOffset(v => Math.min(0,v+1))} style={[styles.navButton, monthOffset >= 0 && styles.disabled]}><Text style={styles.navText}>التالي</Text></TouchableOpacity>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>مصروفات اليوم</Text>
            <Text style={styles.statValue}>{money(todayTotal)}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>عدد عمليات الشهر</Text>
            <Text style={styles.statValue}>{monthExpenses.length.toLocaleString("ar-EG")}</Text>
          </View>
        </View>

        <View style={styles.entryCard}>
          <Text style={styles.sectionTitle}>سجّل مصروف جديد</Text>
          <Text style={styles.hint}>مثال: صرفت ٢٠ جنيه جبت جبنة</Text>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="اكتب المصروف أو استخدم الميكروفون..."
            placeholderTextColor="#8A978D"
            style={styles.input}
            textAlign="right"
            returnKeyType="done"
            onSubmitEditing={saveExpense}
          />
          <View style={styles.actions}>
            <TouchableOpacity style={[styles.voiceButton, listening && styles.recording]} onPress={listening ? () => ExpoSpeechRecognitionModule.stop() : startVoice}>
              <Text style={styles.voiceText}>{listening ? "⏹ إيقاف التسجيل" : "🎙 سجّل بصوتك"}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.saveButton} onPress={saveExpense}>
              <Text style={styles.saveText}>حفظ المصروف</Text>
            </TouchableOpacity>
          </View>
          {recognized ? <Text style={styles.recognized}>سمعت: {recognized}</Text> : null}
          <Text style={styles.smallNote}>الصوت بالعربية المصرية. راجع النص قبل الحفظ للتأكد من المبلغ.</Text>
        </View>

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>مصروفات {monthName}</Text>
          <Text style={styles.count}>{monthExpenses.length.toLocaleString("ar-EG")} عملية</Text>
        </View>
        {monthExpenses.length === 0 ? (
          <View style={styles.empty}>
            <Text style={styles.emptyEmoji}>🧾</Text>
            <Text style={styles.emptyTitle}>لسه مفيش مصروفات</Text>
            <Text style={styles.emptyText}>أول ما تسجل مصروف هيظهر هنا.</Text>
          </View>
        ) : (
          <FlatList
            data={monthExpenses}
            scrollEnabled={false}
            keyExtractor={item => item.id}
            renderItem={({item}) => (
              <View style={styles.expenseRow}>
                <View style={styles.expenseIcon}><Text>🛍️</Text></View>
                <View style={styles.expenseInfo}>
                  <Text style={styles.expenseName}>{item.note}</Text>
                  <Text style={styles.expenseMeta}>{item.category} • {dateLabel(item.createdAt)}</Text>
                </View>
                <View style={styles.amountArea}>
                  <Text style={styles.expenseAmount}>{money(item.amount)}</Text>
                  <TouchableOpacity onPress={() => removeExpense(item.id)}><Text style={styles.delete}>حذف</Text></TouchableOpacity>
                </View>
              </View>
            )}
          />
        )}
        <Text style={styles.footer}>بياناتك محفوظة على نفس الموبايل.</Text>
      </ScrollView>
    </SafeAreaView>
  );
}

function guessCategory(note = "") {
  const s = note.toLowerCase();
  if (/جبن|عيش|خبز|لبن|لحمة|فراخ|خضار|فاكه|رز|سكر|زيت|طعام|أكل|بقال/.test(s)) return "أكل وشرب";
  if (/مسحوق|صابون|منظف|كلور|مناديل|شامبو/.test(s)) return "منظفات";
  if (/بنزين|مواصلات|تاكس|أوبر|ميكروباص|مترو/.test(s)) return "مواصلات";
  if (/كهرب|مياه|غاز|إنترنت|نت|فاتور/.test(s)) return "فواتير";
  if (/دواء|دكتور|صيدلي|علاج/.test(s)) return "صحة";
  if (/مدرس|كتاب|درس|مدرسة/.test(s)) return "تعليم";
  return "أخرى";
}

const styles = StyleSheet.create({
  safe: { flex:1, backgroundColor:"#F4F7F3" },
  container: { padding:18, paddingBottom:36 },
  header: { flexDirection:"row-reverse", justifyContent:"space-between", alignItems:"center", marginBottom:20, marginTop:8 },
  title: { fontSize:27, fontWeight:"800", color:"#173D2B", textAlign:"right" },
  subtitle: { color:"#718076", fontSize:13, marginTop:4, textAlign:"right" },
  logo: { fontSize:34, backgroundColor:"#E2EDE2", padding:10, borderRadius:16, overflow:"hidden" },
  totalCard: { backgroundColor:"#1D5B3B", borderRadius:22, padding:20, marginBottom:12 },
  totalLabel: { color:"#D6E8D9", fontSize:14, textAlign:"right" },
  total: { color:"#FFFFFF", fontSize:31, fontWeight:"800", textAlign:"right", marginTop:8 },
  monthNav: { flexDirection:"row-reverse", justifyContent:"space-between", marginTop:18 },
  navButton: { paddingVertical:8, paddingHorizontal:10, backgroundColor:"#FFFFFF22", borderRadius:10 },
  navText: { color:"#FFFFFF", fontSize:11, fontWeight:"600" },
  disabled: { opacity:0.35 },
  statsRow: { flexDirection:"row", gap:10, marginBottom:14 },
  statCard: { flex:1, backgroundColor:"#FFFFFF", padding:15, borderRadius:16, borderWidth:1, borderColor:"#E8EEE8" },
  statLabel: { color:"#7A887D", fontSize:12, textAlign:"right" },
  statValue: { color:"#234B34", fontSize:17, fontWeight:"800", textAlign:"right", marginTop:7 },
  entryCard: { backgroundColor:"#FFFFFF", padding:17, borderRadius:20, borderWidth:1, borderColor:"#E8EEE8", marginBottom:20 },
  sectionTitle: { color:"#244B34", fontSize:17, fontWeight:"800", textAlign:"right" },
  hint: { color:"#839087", fontSize:12, textAlign:"right", marginTop:6, marginBottom:10 },
  input: { backgroundColor:"#F5F8F5", borderWidth:1, borderColor:"#E1E9E1", borderRadius:13, padding:14, fontSize:15, color:"#203A29" },
  actions: { flexDirection:"row-reverse", gap:9, marginTop:12 },
  voiceButton: { flex:1, backgroundColor:"#E8F1E8", padding:13, borderRadius:12, alignItems:"center" },
  recording: { backgroundColor:"#FBE7E5" },
  voiceText: { color:"#245A39", fontWeight:"700", fontSize:13 },
  saveButton: { flex:1, backgroundColor:"#1D5B3B", padding:13, borderRadius:12, alignItems:"center" },
  saveText: { color:"#FFFFFF", fontWeight:"700", fontSize:13 },
  recognized: { color:"#4D7058", fontSize:12, textAlign:"right", marginTop:10 },
  smallNote: { color:"#9AA49C", fontSize:10, textAlign:"right", marginTop:10 },
  listHeader: { flexDirection:"row-reverse", justifyContent:"space-between", alignItems:"center", marginBottom:10 },
  count: { color:"#87938A", fontSize:11 },
  empty: { backgroundColor:"#FFFFFF", borderRadius:18, padding:25, alignItems:"center", borderWidth:1, borderColor:"#E8EEE8" },
  emptyEmoji: { fontSize:30, marginBottom:8 },
  emptyTitle: { color:"#34523D", fontWeight:"700", fontSize:15 },
  emptyText: { color:"#87938A", fontSize:12, marginTop:5 },
  expenseRow: { backgroundColor:"#FFFFFF", borderRadius:15, padding:13, marginBottom:9, flexDirection:"row-reverse", alignItems:"center", borderWidth:1, borderColor:"#E9EFE9" },
  expenseIcon: { width:38, height:38, borderRadius:12, backgroundColor:"#EFF5EF", alignItems:"center", justifyContent:"center" },
  expenseInfo: { flex:1, marginHorizontal:10 },
  expenseName: { color:"#274632", fontSize:14, fontWeight:"700", textAlign:"right" },
  expenseMeta: { color:"#96A097", fontSize:10, textAlign:"right", marginTop:4 },
  amountArea: { alignItems:"flex-end" },
  expenseAmount: { color:"#1D5B3B", fontWeight:"800", fontSize:13 },
  delete: { color:"#C56A62", fontSize:10, marginTop:5 },
  footer: { color:"#A2ACA4", fontSize:10, textAlign:"center", marginTop:22 }
});
