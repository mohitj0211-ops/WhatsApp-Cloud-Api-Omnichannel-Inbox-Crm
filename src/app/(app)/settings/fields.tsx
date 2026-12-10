/** Moved to the main menu; old links land on the new page. */
import { Redirect } from 'expo-router';

export default function Moved() {
  return <Redirect href="/(app)/fields" />;
}
