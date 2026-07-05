import React, { useState } from 'react';
import { BookOpen, ArrowRight, X, Layers, Code, Settings } from 'lucide-react';
import { Youtube } from './Icons';



const TUTORIAL_DATA = [
  {
    id: 1,
    title: 'Writing the Linker Script (.ld) from Scratch',
    category: 'Memory Layout',
    difficulty: 'Intermediate',
    icon: <Layers size={20} />,
    summary: 'Learn how to define physical FLASH and SRAM blocks, map code execution regions, and reserve space for the Stack and Heap.',
    steps: [
      {
        title: 'Defining Memory Regions',
        text: 'The MEMORY command specifies the start address (ORIGIN) and size (LENGTH) of the MCU physical blocks. For STM32F103, FLASH starts at 0x08000000 (64KB) and SRAM starts at 0x20000000 (20KB).',
        code: `MEMORY\n{\n  FLASH (rx)  : ORIGIN = 0x08000000, LENGTH = 64K\n  SRAM (rwx) : ORIGIN = 0x20000000, LENGTH = 20K\n}`
      },
      {
        title: 'Configuring Code Sections',
        text: 'We map symbols from compiled object files (.o) into the memory regions. Executable code goes in ".text", read-only constants in ".rodata". Both are placed into FLASH (> FLASH).',
        code: `.text :\n{\n  KEEP(*(.isr_vector)) /* Vector table */\n  *(.text)             /* Code instruction */\n  *(.rodata)           /* Constants */\n} > FLASH`
      },
      {
        title: 'Tracking RAM Boundaries',
        text: 'We define symbols like _sdata, _edata, _sbss, and _ebss. These symbols act as pointers to help our startup code know where RAM sections begin and end, allowing us to initialize them at boot.',
        code: `.bss :\n{\n  _sbss = .; /* Start address */\n  *(.bss)\n  _ebss = .;\n} > SRAM`
      }
    ]
  },
  {
    id: 2,
    title: 'Writing the C Startup Code & Reset Handler',
    category: 'Startup Flow',
    difficulty: 'Advanced',
    icon: <Settings size={20} />,
    summary: 'Initialize the Stack Pointer, copy the initialized data segment, zero out the BSS segment, and jump to main().',
    steps: [
      {
        title: 'Building the Interrupt Vector Table',
        text: 'At address 0x08000000, the ARM processor expects pointers. The first entry is the initial Stack Pointer address (_estack). The second entry is the Reset_Handler pointer.',
        code: `__attribute__((section(".isr_vector")))\nuint32_t* isr_vector[] = {\n    (uint32_t*)&_estack,  /* Initial stack pointer */\n    (uint32_t*)&Reset_Handler /* CPU entry point */\n};`
      },
      {
        title: 'Copying the Initialized Data',
        text: 'Global variables with values (like "int status = 1;") are stored in FLASH but must live in SRAM during runtime. We copy them using the boundary symbols we defined in the linker script.',
        code: `uint32_t* src = &_sidata;\nuint32_t* dest = &_sdata;\nwhile(dest < &_edata) {\n    *dest++ = *src++;\n}`
      },
      {
        title: 'Zeroing Out the .bss Section',
        text: 'Uninitialized variables (like "static int ticks;") must start at zero. The Reset_Handler loops through SRAM from _sbss to _ebss and sets each memory address to 0.',
        code: `dest = &_sbss;\nwhile(dest < &_ebss) {\n    *dest++ = 0;\n}`
      }
    ]
  },
  {
    id: 3,
    title: 'Bare-Metal Register GPIO Blinky',
    category: 'Register Mapping',
    difficulty: 'Beginner',
    icon: <Code size={20} />,
    summary: 'Control MCU GPIO pins directly by writing to memory-mapped registers. No HAL, no external libraries.',
    steps: [
      {
        title: 'Clock Control (RCC)',
        text: 'Microcontrollers run at very low power. By default, clocks to all peripheral blocks are disabled. We must write to the RCC (Reset and Clock Control) register to turn on the clock for our GPIO block.',
        code: `#define RCC_BASE      0x40021000\n#define RCC_APB2ENR   *(volatile uint32_t*)(RCC_BASE + 0x18)\n\n// Enable GPIOC Clock\nRCC_APB2ENR |= (1 << 4);`
      },
      {
        title: 'Pin Configuration',
        text: 'We configure the GPIO pin direction. For STM32F103 GPIOC Pin 13, we write to the configuration register (CRH) to set it as an output push-pull pin.',
        code: `#define GPIOC_BASE    0x40011000\n#define GPIOC_CRH     *(volatile uint32_t*)(GPIOC_BASE + 0x04)\n\nGPIOC_CRH &= ~(0xF << 20); // Clear Pin 13 config\nGPIOC_CRH |= (0x2 << 20);  // Output mode 2MHz`
      },
      {
        title: 'Output Data Control (ODR)',
        text: 'We write a logic 1 or 0 to the Output Data Register (ODR) to toggle the voltage on Pin 13, turning our LED on and off in a simple software delay loop.',
        code: `#define GPIOC_ODR     *(volatile uint32_t*)(GPIOC_BASE + 0x0C)\n\n// Toggle Pin 13\nGPIOC_ODR ^= (1 << 13);`
      }
    ]
  }
];

export default function TutorialList() {
  const [activeTutorial, setActiveTutorial] = useState(null);

  return (
    <div id="guides-section" style={{ marginTop: '4rem' }}>
      <div className="section-title">
        <BookOpen size={24} className="logo-icon" />
        <h2>Bare-Metal Guides</h2>
      </div>
      <p className="section-subtitle">
        Master embedded programming by building every file step-by-step. Let's look at the underlying mechanics.
      </p>

      <div className="tutorials-container">
        {TUTORIAL_DATA.map((tut) => (
          <div key={tut.id} className="tutorial-card">
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1rem' }}>
                <span className="tut-meta">{tut.category}</span>
                <span style={{ 
                  fontSize: '0.7rem', 
                  padding: '0.2rem 0.5rem', 
                  borderRadius: '9999px',
                  background: tut.difficulty === 'Advanced' ? 'rgba(239, 68, 68, 0.1)' : tut.difficulty === 'Intermediate' ? 'rgba(249, 115, 22, 0.1)' : 'rgba(16, 185, 129, 0.1)',
                  color: tut.difficulty === 'Advanced' ? '#ef4444' : tut.difficulty === 'Intermediate' ? '#f97316' : '#10b981',
                  fontWeight: 600
                }}>
                  {tut.difficulty}
                </span>
              </div>
              <h3 className="tut-title" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ color: 'var(--accent-cyan)' }}>{tut.icon}</span>
                {tut.title}
              </h3>
              <p className="tut-desc">{tut.summary}</p>
            </div>
            
            <div style={{ display: 'flex', gap: '0.75rem', marginTop: '1rem' }}>
              <button 
                className="btn-secondary" 
                style={{ padding: '0.5rem 0.75rem', fontSize: '0.8rem', width: '100%', justifyContent: 'center' }}
                onClick={() => setActiveTutorial(tut)}
              >
                Read Guide
                <ArrowRight size={14} />
              </button>
              <a 
                href="https://www.st.com/resource/en/reference_manual/dm00135183-stm32f446xx-advanced-armbased-32bit-mcus-stmicroelectronics.pdf" 
                target="_blank" 
                rel="noopener noreferrer" 
                className="btn-secondary" 
                style={{ padding: '0.5rem', borderRadius: 'var(--radius-md)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                title="View Reference Manual"
              >
                <BookOpen size={16} />
              </a>
            </div>
          </div>
        ))}
      </div>

      {/* Tutorial Modal */}
      {activeTutorial && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(5, 8, 14, 0.85)',
          backdropFilter: 'blur(8px)',
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          zIndex: 1000,
          padding: '1rem'
        }}>
          <div className="glass-card" style={{
            maxWidth: '750px',
            width: '100%',
            maxHeight: '90vh',
            overflowY: 'auto',
            padding: '2rem',
            boxShadow: '0 20px 50px rgba(0,0,0,0.5)',
            border: '1px solid var(--accent-cyan-glow)'
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '1.5rem', borderBottom: '1px solid var(--border-color)', paddingBottom: '1rem' }}>
              <div>
                <span className="tut-meta">{activeTutorial.category}</span>
                <h3 style={{ fontSize: '1.5rem', marginTop: '0.25rem' }}>{activeTutorial.title}</h3>
              </div>
              <button 
                onClick={() => setActiveTutorial(null)}
                style={{ background: 'transparent', border: 'none', color: 'var(--text-secondary)', cursor: 'pointer' }}
              >
                <X size={24} />
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '2rem' }}>
              {activeTutorial.steps.map((step, idx) => (
                <div key={idx} style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <h4 style={{ display: 'flex', gap: '0.5rem', alignItems: 'center', color: 'white' }}>
                    <span style={{ 
                      width: '24px', 
                      height: '24px', 
                      borderRadius: '50%', 
                      background: 'var(--accent-cyan-glow)', 
                      color: 'var(--accent-cyan)',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '0.8rem',
                      fontWeight: 700
                    }}>
                      {idx + 1}
                    </span>
                    {step.title}
                  </h4>
                  <p style={{ fontSize: '0.9rem', color: 'var(--text-secondary)' }}>{step.text}</p>
                  <pre style={{ 
                    background: 'var(--bg-terminal)', 
                    padding: '1rem', 
                    borderRadius: 'var(--radius-md)', 
                    fontFamily: 'var(--font-mono)', 
                    fontSize: '0.8rem',
                    color: '#a7f3d0',
                    overflowX: 'auto',
                    border: '1px solid var(--border-color)'
                  }}>
                    <code>{step.code}</code>
                  </pre>
                </div>
              ))}
            </div>

            <div style={{ 
              marginTop: '2rem', 
              borderTop: '1px solid var(--border-color)', 
              paddingTop: '1.5rem',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1rem'
            }}>
              <span style={{ fontSize: '0.85rem', color: 'var(--text-secondary)' }}>
                Refer to STMicroelectronics official documentation for register details:
              </span>
              <a 
                href="https://www.st.com/resource/en/reference_manual/dm00135183-stm32f446xx-advanced-armbased-32bit-mcus-stmicroelectronics.pdf" 
                target="_blank" 
                rel="noopener noreferrer" 
                className="btn-secondary"
                style={{ padding: '0.6rem 1.2rem', fontSize: '0.8rem' }}
              >
                <BookOpen size={14} style={{ marginRight: '6px', verticalAlign: 'middle' }} />
                STM32F446 Reference Manual
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
