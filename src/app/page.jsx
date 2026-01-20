"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function Home() {
  const [name, setName] = useState("");
  const router = useRouter();

  return (
    <main className="h-screen flex items-center justify-center bg-gradient-to-r from-blue-400 to-indigo-500">
      <div className="bg-white p-8 rounded shadow w-80">
        <h1 className="text-2xl font-bold mb-4 text-center text-black">
          Calling App
        </h1>

        <input
          type="text"
          placeholder="Your name"
          className="w-full border p-2 mb-4 text-black"
          onChange={(e) => setName(e.target.value)}
        />

        <div className="flex gap-2">
          <button
            onClick={() => name && router.push(`/call?user=${name}&type=audio`)}
            className="flex-1 bg-green-600 text-white py-2 rounded flex items-center justify-center gap-2"
          >
            📞 Voice Call
          </button>
          <button
            onClick={() => name && router.push(`/call?user=${name}&type=video`)}
            className="flex-1 bg-blue-600 text-white py-2 rounded flex items-center justify-center gap-2"
          >
            📹 Video Call
          </button>
        </div>  
      </div>
    </main>
  );
}
