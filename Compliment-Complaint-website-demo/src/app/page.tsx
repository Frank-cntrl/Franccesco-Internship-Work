import Navbar from "@/components/Navbar";
import DemoTransformation from "@/components/DemoTransformation";
import HowItWorks from "@/components/HowItWorks";
import ExampleTransformation from "@/components/ExampleTransformation";
import InputTypes from "@/components/InputTypes";
import Benefits from "@/components/Benefits";
import FutureVision from "@/components/FutureVision";
import Footer from "@/components/Footer";

export default function Home() {
  return (
    <>
      <Navbar />
      <main>
        <DemoTransformation />
        <HowItWorks />
        <ExampleTransformation />
        <InputTypes />
        <Benefits />
        <FutureVision />
      </main>
      <Footer />
    </>
  );
}
